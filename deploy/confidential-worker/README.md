# Confidential Harness checks

This pilot targets one transient Linux AMD SEV-SNP VM on an enrolled free server. The Mac controls a single lease, verifies the guest and transfers an approved Git bundle. Whole agent sessions remain held. Hardware qualification, a measured boot image and a successful full check are pending. The pilot allows up to three hours for one release check.

## Trust and limits

Trust the Mac, its enrollment files, AMD silicon and signing roots, current firmware, the reviewed measured guest and the pinned checks image. An administrator with hypervisor, physical or recycled-disk access should see only bootstrap material, ciphertext and traffic metadata. The host can interrupt service, withhold cleanup observations and exploit residual physical or side-channel risks. A hypervisor readback records what its management API reported. It cannot independently establish forensic erasure by a dishonest operator.

The Mac pins the chip, VM report ID, product, minimum firmware patch levels and launch measurement. It checks the signed VCEK report, AMD certificate chain and current revocation list. The report binds a fresh TLS 1.3 exporter to the intended commit and bundle digest. Debugging, migration and SMT-enabled guest policies are rejected. The guest holds its TLS key in memory. A challenge and public attestation evidence cross the connection before admission. The Mac sends source only on the admitted connection. It saves the signed report and the policy privately before transfer.

The guest creates a fresh dm-crypt mapping on RAM-backed storage. The kernel holds the random scratch key. The child container receives a single scratch mount, a read-only image and an isolated network namespace. Its commands run with a fixed environment, no Linux capabilities, no host directories, no Docker socket and no attestation device. Only the guest controller can obtain quotes. The result follows removal of scratch and retirement of its key. The service powers down on completion or timeout. The Mac destroys the transient VM if necessary and checks its UUID has disappeared. A cleanup failure leaves the lease claimed for reconciliation.

Provider sessions stay on the Macs. Keep Tracker signing with the existing Mac broker. A later session adapter needs its own lease-scoped authorization and a demonstrated full check before enabling private agent sessions.

## Build and enrollment

1. On a trusted builder, run `build-image.sh PUBLIC_TOOLCHAIN_COMMIT` from this directory. It stages the public Rust and Bun manifests and installs the browser, dependencies and caches for offline checks. Record Docker's immutable image ID. The selected public toolchain revision must match the check's lockfiles. The guest never pulls images.
2. Run `stage-guest.sh NEW_ABSOLUTE_DIRECTORY sha256:IMAGE_ID`. The overlay contains the Linux/amd64 controller, the check image ID, scratch management and the one-shot systemd unit. Install the overlay and preload the checks image into a sealed Linux guest image with Docker, cryptsetup, ext4 and util-linux. The boot process must use volatile storage for all writable OS and engine state, disable swap, dumps, kexec, emergency shells, host-supplied startup scripts and interactive login, and start the unit only once.
3. For the actual server firmware and vCPU configuration, independently reproduce the SNP launch measurement on a trusted machine. It must authenticate the kernel, initrd, command line, immutable root including the controller, and pinned checks image. A verified boot chain with an embedded dm-verity root can authenticate the root filesystem. Enroll the independently calculated measurement only after checking tamper rejection across that chain. Firmware-only measurements leave the workload unauthenticated. The overlay alone supplies no boot measurement.
4. On the Mac, prepare `git bundle create /private/path/input.bundle HEAD refs/remotes/origin/main` from the reviewed checkout. The bundle includes the candidate and reviewed main histories. The guest requires main to be an ancestor, uses it for debt comparisons and runs `bun run check --release --exact --commit COMMIT` with no Git remote. Review the bundle scope, use a private destination and calculate its SHA-256. Bind `harness.commit=COMMIT` and `harness.bundle=SHA256` in the measured guest command line. Keep task data and credentials out of VM metadata, bootstrap logs and container images.
5. Provision a task-owned transient SNP domain on the free server using existing authorized management access. Give it the lease marker shown below, set poweroff, reboot and crash actions to destroy, and attach only read-only storage. Use an authenticated, existing libvirt TLS connection for independent lifecycle control. Use a loopback tunnel on the Mac to guest TCP port 9443. The host-specific image builder, tunnel and management enrollment depend on the available hardware. No cloud provisioning or key creation is included.
6. On the Mac, install the command from a reviewed checkout with `install-client.sh` and a Tracker build that includes `confidential`. Put the public lease policy into `~/.config/harness/confidential-workers/LEASE/lease.json`. Both the root and lease directories require mode 0700, the file requires 0600 and all belong to the operator.

```xml
<metadata><lease xmlns="urn:harness:confidential-worker:v1" id="LEASE"/></metadata>
```

| Policy field              | Source                                                                                                          |
| ------------------------- | --------------------------------------------------------------------------------------------------------------- |
| DomainUUID, ManagementURI | Exact owned transient libvirt domain and existing qemu+tls management endpoint                                  |
| Tunnel                    | Numeric loopback address and port on the Mac                                                                    |
| Commit, BundleDigest      | Reviewed 40-hex Git commit and 64-hex SHA-256 of its private bundle                                             |
| SNP.Product, SNP.ChipID   | Enrolled Milan or Genoa machine, 128-hex chip identifier                                                        |
| SNP.ReportID              | 64-hex per-VM report identifier from a public-only enrollment exchange for the owned boot                       |
| SNP.Measurement           | Independently derived 96-hex launch measurement                                                                 |
| SNP.MinimumTCB            | Product-specific reviewed bootloader, TEE, SNP and microcode minimums, using BlSpl, TeeSpl, SnpSpl and UcodeSpl |

Execute `tracker confidential check LEASE /private/path/input.bundle`. The controller accepts each lease once. After a lost connection or controller interruption, use `tracker confidential reconcile LEASE` to finish the owned cleanup. Retain the private admission and state files on the Mac. Only the status, revision, proof digest and deletion observation belong in shared notes. The controller admits no cloud target and has no provider-login interface.

## Verification

```sh
go test -race -count=1 ./...
go vet ./...
python3 -B -m unittest -v test_manage
```

The fixtures exercise the channel, signed SNP policy checks and denial paths, scratch lifetime, ownership and teardown reconciliation. The libvirt inventory, trust roots and check workload in those tests are fixtures. Live acceptance requires a vendor-signed report from the enrolled machine, a rejected altered boot, successful offline `bun run check` on the exact revision, a guest cleanup receipt and independent domain disappearance, including a failed or interrupted lease.

Google Confidential Space on Intel TDX is a platform alternative with workload digest and nonce claims. Azure DCasv5 and supported AWS EC2 instances offer SNP. Rented Genoa EPYC machines require firmware and attestation qualification. The free-server pilot currently implements the AMD verifier. Each additional platform needs its own validated admission and cleanup integration. [Google Confidential Space](https://docs.cloud.google.com/docs/security/confidential-space) · [Azure guest attestation](https://learn.microsoft.com/en-us/azure/confidential-computing/guest-attestation-confidential-vms) · [AWS SNP attestation](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/snp-attestation.html)
