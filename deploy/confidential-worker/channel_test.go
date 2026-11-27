package main

import (
	"bytes"
	"context"
	"crypto/ed25519"
	"crypto/rand"
	"crypto/tls"
	"errors"
	"io"
	"net"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

// These are synthetic guest and issuer fixtures. Only the transport and cleanup
// are exercised end to end here; the fixture signature is never a production root.
func TestReleaseOverAttestedConnection(t *testing.T) {
	public, private, err := ed25519.GenerateKey(rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	for _, name := range []string{"pass", "wrong channel", "bad signature", "wrong source", "check fails", "unconfirmed key retirement"} {
		t.Run(name, func(t *testing.T) {
			data := []byte("test revision")
			job := workload{strings.Repeat("a", 40), digest(data)}
			if name == "wrong source" {
				job.Bundle = digest([]byte("different revision"))
			}
			cert, err := guestCertificate()
			if err != nil {
				t.Fatal(err)
			}
			guest, mac := net.Pipe()
			defer guest.Close()
			defer mac.Close()
			server := tls.Server(guest, &tls.Config{MinVersion: tls.VersionTLS13, Certificates: []tls.Certificate{cert}})
			client := tls.Client(mac, &tls.Config{MinVersion: tls.VersionTLS13, InsecureSkipVerify: true})
			ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
			defer cancel()
			root := t.TempDir()
			t.Setenv("TMPDIR", root)
			called := false
			done := make(chan error, 1)
			go func() {
				defer guest.Close()
				done <- handleGuest(ctx, server, job, func(_ context.Context, nonce string) ([]byte, error) {
					if name == "wrong channel" {
						nonce = "other TLS channel"
					}
					sig := ed25519.Sign(private, []byte(nonce))
					if name == "bad signature" {
						sig[0] ^= 1
					}
					return sig, nil
				}, guestActions{func(_ context.Context, dir, commit string) error {
					called = true
					input, err := os.ReadFile(filepath.Join(dir, "input.bundle"))
					if err != nil || !bytes.Equal(input, data) || commit != job.Commit {
						return errors.New("wrong source received")
					}
					if name == "check fails" {
						return errors.New("synthetic check failure")
					}
					return nil
				}, func(context.Context) error {
					if name == "unconfirmed key retirement" {
						return errors.New("busy mapping")
					}
					return nil
				}})
			}()
			source := bytes.NewReader(data)
			proof, err := sendCheck(ctx, client, source, int64(len(data)), func(_ context.Context, sig []byte, nonce string) error {
				if !ed25519.Verify(public, []byte(nonce), sig) {
					return errors.New("unverified")
				}
				return nil
			})
			mac.Close()
			<-done
			if (err == nil) != (name == "pass") || (proof != "") != (name == "pass") {
				t.Fatalf("unexpected receipt for %s", name)
			}
			rejected := name == "wrong channel" || name == "bad signature"
			if rejected && source.Len() != len(data) {
				t.Fatal("read source before admission")
			}
			if called != (name == "pass" || name == "check fails" || name == "unconfirmed key retirement") {
				t.Fatal("wrong check invocation")
			}
			files, err := os.ReadDir(root)
			if err != nil || len(files) != 0 {
				t.Fatal("scratch was retained")
			}
		})
	}
}

func TestStageOnlyEnrolledBytes(t *testing.T) {
	path := filepath.Join(t.TempDir(), "input.bundle")
	before := []byte("approved snapshot")
	if err := os.WriteFile(path, before, 0600); err != nil {
		t.Fatal(err)
	}
	if f, err := stageBundle(path, digest(nil)); err == nil {
		f.Close()
		t.Fatal("wrong input accepted")
	}
	f, err := stageBundle(path, digest(before))
	if err != nil {
		t.Fatal(err)
	}
	defer f.Close()
	if err := os.WriteFile(path, []byte("changed"), 0600); err != nil {
		t.Fatal(err)
	}
	got, err := io.ReadAll(f)
	if err != nil || !bytes.Equal(got, before) {
		t.Fatal("input changed after enrollment")
	}
}

func TestAdmissionReceiptCannotBeReused(t *testing.T) {
	dir := t.TempDir()
	raw := []byte("synthetic signed hardware report")
	if err := recordAdmission(dir, raw, "challenge", lease{}); err != nil {
		t.Fatal(err)
	}
	if err := recordAdmission(dir, raw, "other challenge", lease{}); err == nil {
		t.Fatal("lease admitted twice")
	}
	st, err := os.Stat(filepath.Join(dir, "admission.json"))
	if err != nil || st.Mode().Perm() != 0600 {
		t.Fatal("proof store permission mismatch")
	}
}
