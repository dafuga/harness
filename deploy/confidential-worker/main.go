package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"time"
)

func main() {
	ctx, cancel := context.WithTimeout(context.Background(), 110*time.Minute)
	defer cancel()
	if err := dispatch(ctx, os.Args[1:]); err != nil {
		fmt.Fprintln(os.Stderr, "Confidential check incomplete:", err)
		os.Exit(1)
	}
}

func dispatch(ctx context.Context, args []string) error {
	if len(args) == 1 && args[0] == "guest-snp" {
		job := workload{os.Getenv("CHECK_COMMIT"), os.Getenv("CHECK_BUNDLE_SHA256")}
		return serve(ctx, job, job.quoteSNP)
	}
	if len(args) != 4 || args[0] != "check" {
		return errors.New("usage: confidential-worker check LEASE.json LOOPBACK:PORT INPUT.bundle")
	}
	data, err := os.ReadFile(args[1])
	if err != nil {
		return errors.New("cannot load lease")
	}
	var l lease
	if json.Unmarshal(data, &l) != nil || !l.valid() {
		return errors.New("invalid lease")
	}
	input, err := stageBundle(args[3], l.BundleDigest)
	if err != nil {
		return errors.New("cannot open bundle")
	}
	defer input.Close()
	admit := func(ctx context.Context, raw []byte, nonce string) error {
		if err := l.admitSNP(ctx, raw, nonce); err != nil {
			return err
		}
		return recordAdmission(filepath.Dir(args[1]), raw, nonce, l)
	}
	proof, err := release(ctx, args[2], input, admit)
	if err != nil {
		return err
	}
	return json.NewEncoder(os.Stdout).Encode(map[string]string{"result": "passed", "guestScratch": "removed", "scratchKey": "retired", "attestationSha256": proof, "commit": l.Commit, "instanceId": l.SNP.ReportID, "providerDeletion": "pending"})
}

// Reserve this controller enrollment once. Persist the signed report on the Mac
// before the first source byte leaves it, also when the guest later disappears.
func recordAdmission(dir string, raw []byte, nonce string, l lease) error {
	file, err := os.OpenFile(filepath.Join(dir, "admission.json"), os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0600)
	if err != nil {
		return errors.New("lease already admitted or proof store unavailable")
	}
	record := struct {
		VerifiedAt   time.Time
		ChannelNonce string
		Policy       lease
		SignedReport []byte
	}{time.Now().UTC(), nonce, l, raw}
	err = json.NewEncoder(file).Encode(record)
	if err == nil {
		err = file.Sync()
	}
	closed := file.Close()
	if err != nil || closed != nil {
		return errors.New("cannot persist admission receipt")
	}
	return nil
}
