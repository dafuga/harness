package main

import (
	"context"
	"crypto/rand"
	"crypto/tls"
	"encoding/binary"
	"errors"
	"io"
	"net"
	"os"
	"time"
)

type admitFunc func(context.Context, []byte, string) error

func release(ctx context.Context, addr string, source *os.File, admit admitFunc) (string, error) {
	if !localTunnel(addr) {
		return "", errors.New("use a loopback port forwarded to the lease")
	}
	stat, err := source.Stat()
	if err != nil || !stat.Mode().IsRegular() || stat.Size() < 1 || stat.Size() > maxBundle {
		return "", errors.New("invalid source bundle")
	}
	raw, err := (&net.Dialer{Timeout: 10 * time.Second}).DialContext(ctx, "tcp", addr)
	if err != nil {
		return "", errors.New("lease tunnel unavailable")
	}
	defer raw.Close()
	// The guest has a per-boot certificate. The issuer-signed hardware evidence
	// authenticates this exact TLS exporter before sendCheck reads any source.
	conn := tls.Client(raw, &tls.Config{MinVersion: tls.VersionTLS13, InsecureSkipVerify: true})
	defer conn.Close()
	return sendCheck(ctx, conn, source, stat.Size(), admit)
}

func sendCheck(ctx context.Context, conn *tls.Conn, source io.Reader, size int64, admit admitFunc) (string, error) {
	if err := handshake(ctx, conn); err != nil {
		return "", err
	}
	challenge := make([]byte, 32)
	if _, err := io.ReadFull(rand.Reader, challenge); err != nil {
		return "", err
	}
	if _, err := conn.Write(challenge); err != nil {
		return "", err
	}
	token, err := readEvidence(conn)
	if err != nil {
		return "", err
	}
	nonce, err := channelNonce(conn, challenge)
	if err != nil {
		return "", err
	}
	verifyCtx, cancel := context.WithTimeout(ctx, 30*time.Second)
	defer cancel()
	if err = admit(verifyCtx, token, nonce); err != nil {
		return "", err
	}
	end, _ := ctx.Deadline()
	if err = conn.SetDeadline(end); err != nil {
		return "", err
	}
	if err = binary.Write(conn, binary.BigEndian, uint64(size)); err != nil {
		return "", err
	}
	if _, err = io.CopyN(conn, source, size); err != nil {
		return "", err
	}
	var result [1]byte
	if _, err = io.ReadFull(conn, result[:]); err != nil {
		return "", errors.New("missing guest result")
	}
	if result[0] != 0 {
		return "", errors.New("guest check failed")
	}
	return digest(token), nil
}
