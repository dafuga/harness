package main

import (
	"context"
	"crypto/rand"
	"crypto/x509"
	"encoding/hex"
	"math/big"
	"strings"
	"testing"
	"time"

	"github.com/google/go-sev-guest/abi"
	"github.com/google/go-sev-guest/kds"
	fixture "github.com/google/go-sev-guest/testing"
	"github.com/google/go-sev-guest/verify"
	"github.com/google/go-sev-guest/verify/testdata"
	"github.com/google/go-sev-guest/verify/trust"
)

type fixtureCollateral struct {
	trust.HTTPSGetter
	crl []byte
}

func (c fixtureCollateral) Get(url string) ([]byte, error) {
	if strings.HasSuffix(url, "/crl") {
		return c.crl, nil
	}
	return c.HTTPSGetter.Get(url)
}

func TestSignedSNPAdmission(t *testing.T) {
	r, err := abi.ReportToProto(testdata.AttestationBytes)
	if err != nil {
		t.Fatal(err)
	}
	now := time.Now()
	issued := now.Add(-time.Hour)
	b := fixture.AmdSignerBuilder{ProductName: "Milan-B0", Keys: fixture.DefaultAmdKeys(), CSPID: "fixture",
		ArkCreationTime: issued, AskCreationTime: issued, AsvkCreationTime: issued, VcekCreationTime: issued, VlekCreationTime: issued,
		TCB: kds.TCBVersion(r.ReportedTcb)}
	copy(b.HWID[:], r.ChipId)
	b.VcekCustom.Extensions = fixture.CustomExtensions(kds.DecomposeTCBVersion(b.TCB), r.ChipId, b.CSPID, b.ProductName)
	signer, err := b.TestOnlyCertChain()
	if err != nil {
		t.Fatal(err)
	}
	getter, err := fixture.FakeKDSFromSigner(signer)
	if err != nil {
		t.Fatal(err)
	}
	l := lease{Commit: strings.Repeat("a", 40), BundleDigest: strings.Repeat("b", 64), SNP: &snpPolicy{Product: "Milan",
		ChipID: hex.EncodeToString(r.ChipId), ReportID: hex.EncodeToString(r.ReportId), Measurement: hex.EncodeToString(r.Measurement), MinimumTCB: kds.DecomposeTCBVersion(b.TCB)}}
	nonce := "synthetic local channel"
	data := (workload{l.Commit, l.BundleDigest}).reportData(nonce)
	r.ReportData = data[:]
	for _, name := range []string{"approved", "guest debug", "migration", "bad signature", "stale CRL", "low launch TCB", "different image", "replay"} {
		t.Run(name, func(t *testing.T) {
			r.Policy = abi.SnpPolicyToBytes(abi.SnpPolicy{Debug: name == "guest debug", MigrateMA: name == "migration"})
			r.CurrentTcb = r.ReportedTcb
			r.CommittedTcb = r.ReportedTcb
			r.LaunchTcb = r.ReportedTcb
			if name == "low launch TCB" {
				r.LaunchTcb = 0
			}
			raw, err := abi.ReportToAbiBytes(r)
			if err != nil {
				t.Fatal(err)
			}
			a, z, err := signer.Sign(abi.SignedComponent(raw))
			if err != nil {
				t.Fatal(err)
			}
			if err = abi.SetSignature(a, z, raw); err != nil {
				t.Fatal(err)
			}
			if name == "bad signature" {
				raw[0x2a0] ^= 1
			}
			next := now.Add(time.Hour)
			if name == "stale CRL" {
				next = now.Add(-time.Minute)
			}
			crl, err := x509.CreateRevocationList(rand.Reader, &x509.RevocationList{Number: big.NewInt(1), ThisUpdate: issued, NextUpdate: next}, signer.Ark, signer.Keys.Ark)
			if err != nil {
				t.Fatal(err)
			}
			root := trust.AMDRootCertsProduct("Milan")
			root.ProductCerts = &trust.ProductCerts{Ark: signer.Ark, Ask: signer.Ask}
			opts := &verify.Options{Now: now, Getter: fixtureCollateral{getter, crl}, TrustedRoots: map[string][]*trust.AMDRootCerts{"Milan": {root}}}
			policy := *l.SNP
			if name == "different image" {
				policy.Measurement = strings.Repeat("e", 96)
			}
			expected := nonce
			if name == "replay" {
				expected = "new local channel"
			}
			selected := l
			selected.SNP = &policy
			err = selected.verifyReport(context.Background(), raw, expected, opts)
			if (err == nil) != (name == "approved") {
				t.Fatalf("admission outcome: %v", err)
			}
		})
	}
}
