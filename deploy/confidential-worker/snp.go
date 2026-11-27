package main

import (
	"bytes"
	"context"
	"crypto/sha512"
	"encoding/hex"
	"errors"

	"github.com/google/go-sev-guest/abi"
	"github.com/google/go-sev-guest/client"
	"github.com/google/go-sev-guest/kds"
	"github.com/google/go-sev-guest/validate"
	"github.com/google/go-sev-guest/verify"
)

// The Mac operator supplies the independently reproduced measurement of a locked
// boot chain covering the kernel, initrd, rootfs and worker, never firmware alone.
type snpPolicy struct {
	Measurement, ChipID, ReportID, Product string
	MinimumTCB                             kds.TCBParts
}

func nonzeroHex(value string, size int) bool {
	b, err := hex.DecodeString(value)
	return err == nil && len(b) == size && !bytes.Equal(b, make([]byte, size))
}

func (p snpPolicy) valid() bool {
	return (p.Product == "Genoa" || p.Product == "Milan") && nonzeroHex(p.Measurement, 48) &&
		nonzeroHex(p.ChipID, 64) && nonzeroHex(p.ReportID, 32) && p.MinimumTCB.SnpSpl > 0 && p.MinimumTCB.UcodeSpl > 0
}

func (j workload) reportData(nonce string) [64]byte {
	return sha512.Sum512([]byte("harness-checks-snp-v1\x00" + nonce + "\x00" + j.Commit + "\x00" + j.Bundle))
}

func (j workload) quoteSNP(_ context.Context, nonce string) ([]byte, error) {
	provider, err := client.GetQuoteProvider()
	if err != nil {
		return nil, errors.New("SNP device unavailable")
	}
	raw, err := provider.GetRawQuote(j.reportData(nonce))
	if err != nil || len(raw) < abi.ReportSize {
		return nil, errors.New("hardware quote unavailable")
	}
	return raw[:abi.ReportSize], nil
}

func (l lease) admitSNP(ctx context.Context, raw []byte, nonce string) error {
	return l.verifyReport(ctx, raw, nonce, verify.DefaultOptions())
}

func (l lease) verifyReport(ctx context.Context, raw []byte, nonce string, opts *verify.Options) error {
	if !l.valid() || len(raw) != abi.ReportSize {
		return errors.New("invalid SNP admission")
	}
	report, err := abi.ReportToProto(raw)
	if err != nil {
		return errors.New("invalid hardware report")
	}
	p := l.SNP
	if report.Cpuid1EaxFms != 0 && kds.ProductLineFromFms(report.Cpuid1EaxFms) != p.Product {
		return errors.New("wrong enrolled processor family")
	}
	reportID, _ := hex.DecodeString(p.ReportID)
	chipID, _ := hex.DecodeString(p.ChipID)
	measurement, _ := hex.DecodeString(p.Measurement)
	data := (workload{l.Commit, l.BundleDigest}).reportData(nonce)
	if !bytes.Equal(report.ReportData, data[:]) || !bytes.Equal(report.ChipId, chipID) || !bytes.Equal(report.ReportId, reportID) || !bytes.Equal(report.Measurement, measurement) {
		return errors.New("wrong hardware, boot, lease or channel")
	}
	opts.Getter = collateral{ctx, opts.Getter, opts.Now}
	opts.CheckRevocations = true
	opts.Product, err = kds.ParseProductLine(p.Product)
	if err != nil {
		return errors.New("unsupported SNP product")
	}
	evidence, err := verify.GetAttestationFromReportContext(ctx, report, opts)
	if err != nil || verify.SnpAttestationContext(ctx, evidence, opts) != nil {
		return errors.New("SNP signature, endorsement or revocation check failed")
	}
	vmpl := 0
	return validate.SnpAttestation(evidence, &validate.Options{VMPL: &vmpl, GuestPolicy: abi.SnpPolicy{},
		ChipID: chipID, ReportID: reportID, Measurement: measurement, ReportData: data[:], MinimumTCB: p.MinimumTCB, MinimumLaunchTCB: p.MinimumTCB})
}
