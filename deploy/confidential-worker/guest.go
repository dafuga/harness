package main

import (
	"context"
	"crypto/sha256"
	"crypto/tls"
	"encoding/binary"
	"encoding/hex"
	"errors"
	"io"
	"net"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
)

type workload struct{ Commit, Bundle string }
type attestFunc func(context.Context, string) ([]byte, error)
type runFunc func(context.Context, string, string) error

func serve(ctx context.Context, job workload, attest attestFunc) error {
	if !regexp.MustCompile("^[0-9a-f]{40}$").MatchString(job.Commit) || !regexp.MustCompile("^[0-9a-f]{64}$").MatchString(job.Bundle) {
		return errors.New("missing approved input")
	}
	cert, err := guestCertificate()
	if err != nil {
		return err
	}
	listener, err := net.Listen("tcp", ":9443")
	if err != nil {
		return err
	}
	defer listener.Close()
	stop := context.AfterFunc(ctx, func() { listener.Close() })
	defer stop()
	raw, err := listener.Accept()
	if err != nil {
		return err
	}
	defer raw.Close()
	conn := tls.Server(raw, &tls.Config{Certificates: []tls.Certificate{cert}, MinVersion: tls.VersionTLS13})
	defer conn.Close()
	return handleGuest(ctx, conn, job, attest, guestActions{runChecks, closeScratch})
}

type guestActions struct {
	run  runFunc
	seal func(context.Context) error
}

func closeScratch(ctx context.Context) error {
	return exec.CommandContext(ctx, "/usr/local/bin/close-confidential-scratch").Run()
}

func handleGuest(ctx context.Context, conn *tls.Conn, job workload, attest attestFunc, actions guestActions) error {
	if err := handshake(ctx, conn); err != nil {
		return err
	}
	challenge := make([]byte, 32)
	if _, err := io.ReadFull(conn, challenge); err != nil {
		return err
	}
	nonce, err := channelNonce(conn, challenge)
	if err != nil {
		return err
	}
	token, err := attest(ctx, nonce)
	if err != nil {
		return err
	}
	if err = writeEvidence(conn, token); err != nil {
		return err
	}
	end, _ := ctx.Deadline()
	if err = conn.SetDeadline(end); err != nil {
		return err
	}
	result, err := receiveAndCheck(ctx, conn, job, actions.run)
	if err != nil {
		return err
	}
	if err = actions.seal(ctx); err != nil {
		return errors.New("scratch key retirement unconfirmed")
	}
	_, err = conn.Write([]byte{result})
	return err
}

// The one-byte result is returned only after removing the run directory.
func receiveAndCheck(ctx context.Context, r io.Reader, job workload, run runFunc) (result byte, err error) {
	var size uint64
	if err = binary.Read(r, binary.BigEndian, &size); err != nil || size == 0 || size > maxBundle {
		return 0, errors.New("invalid input size")
	}
	dir, err := os.MkdirTemp(os.Getenv("TMPDIR"), "harness-confidential-")
	if err != nil {
		return 0, err
	}
	defer func() {
		if cleanup := os.RemoveAll(dir); cleanup != nil {
			err = cleanup
		}
	}()
	path := filepath.Join(dir, "input.bundle")
	if err = receiveBundle(r, path, int64(size), job.Bundle); err != nil {
		return 0, err
	}
	if err = run(ctx, dir, job.Commit); err != nil {
		return 1, nil
	}
	return 0, nil
}

func receiveBundle(r io.Reader, path string, size int64, expected string) error {
	f, err := os.OpenFile(path, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0600)
	if err != nil {
		return err
	}
	h := sha256.New()
	_, err = io.CopyN(io.MultiWriter(f, h), r, size)
	closed := f.Close()
	if err != nil || closed != nil || hex.EncodeToString(h.Sum(nil)) != expected {
		return errors.New("input incomplete or unexpected")
	}
	return nil
}

func runChecks(ctx context.Context, dir, commit string) error {
	cmd := exec.CommandContext(ctx, "/usr/local/bin/run-confidential-container", dir, commit)
	cmd.Env = []string{"PATH=/usr/local/bin:/usr/bin:/bin", "HOME=" + dir, "CI=1", "GIT_TERMINAL_PROMPT=0", "RUSTUP_HOME=/opt/rustup", "CARGO_HOME=" + dir + "/.cargo"}
	cmd.Dir = dir
	return cmd.Run()
}
