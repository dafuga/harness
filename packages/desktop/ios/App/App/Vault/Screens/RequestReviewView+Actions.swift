import SwiftUI

@available(iOS 17.0, *)
extension RequestReviewView {
    var missingItem: some View {
        card {
            VStack(alignment: .leading, spacing: 10) {
                Text("Vault item missing").font(.headline)
                kvRow("Site", request.site ?? request.service)
                    .accessibilityIdentifier("missing-item-site")
                kvRow("Account", request.account ?? "Not supplied by the requester")
                    .accessibilityIdentifier("missing-item-account")
                Button {
                    var entry = VaultEntry(service: request.service, username: request.account ?? "", password: "")
                    entry.domain = request.websiteDomain ?? request.site
                    adding = entry
                } label: {
                    Text("Add it now")
                        .font(.headline)
                        .foregroundStyle(VaultTheme.primaryContrast(scheme))
                        .frame(maxWidth: .infinity, minHeight: 46)
                        .background(Capsule().fill(VaultTheme.primary(scheme)))
                }
                .buttonStyle(.plain)
                .accessibilityIdentifier("add-requested-entry")
                denyButton
            }
        }
        .disabled(actionsDisabled)
    }

    var approval: some View {
        let isDisabled = approvalBlocked || actionsDisabled
        return VStack(alignment: .leading, spacing: 12) {
            // A deferred sign-in asks for its code later, once the site wants it.
            if !approvalOnly && request.deferredOtp != true { codeField }
            Button { send(approved: true) } label: {
                Label(approvalTitle, systemImage: "faceid")
                    .font(.headline)
                    .foregroundStyle(isDisabled ? Color.secondary : VaultTheme.primaryContrast(scheme))
                    .frame(maxWidth: .infinity, minHeight: 48)
                    .background(Capsule().fill(isDisabled ? Color.secondary.opacity(0.24) : VaultTheme.primary(scheme)))
                    .opacity(isDisabled ? 0.65 : 1)
            }
            .buttonStyle(.plain)
            .accessibilityIdentifier("approve-request")
            .disabled(isDisabled)
            denyButton
                .padding(.top, 6)
        }
        .disabled(actionsDisabled)
    }

    private var codeRequired: Bool { model.requiresServiceOTP(for: request, entry: selection) }

    private var codeField: some View {
        card {
            VStack(alignment: .leading, spacing: 8) {
                Text(codeRequired ? "Required verification code" : "Optional verification code")
                    .font(.subheadline.weight(.semibold))
                ProtectedField("One-time code", text: $otp, secure: true)
                    .frame(minHeight: 36)
                    .accessibilityIdentifier("request-otp")
            }
        }
    }

    private var approvalBlocked: Bool {
        if releasesLogin && model.entry(selection, for: request) == nil { return true }
        return codeRequired && otp.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
    }

    private var denyButton: some View {
        Button(role: .destructive) { send(approved: false) } label: {
            Text("Refuse")
                .font(.subheadline.weight(.semibold))
                .frame(maxWidth: .infinity, minHeight: 44)
        }
        .buttonStyle(.bordered)
        .tint(.red)
        .accessibilityIdentifier("deny-request")
    }

    private var approvalTitle: String {
        ProcessInfo.processInfo.isiOSAppOnMac || ProcessInfo.processInfo.isMacCatalystApp
            ? "Approve with Touch ID" : "Approve with Face ID"
    }

    private func send(approved: Bool) {
        let answer = RequestAnswer(approved: approved, otp: approved ? otp : "", entry: selection)
        otp = ""
        Task {
            if await model.decide(request, at: connection, answer: answer) { dismiss() }
        }
    }
}
