import { FormEvent, useState } from "react";
import { login, register, resetPasswordWithBackupCode } from "../api/client";
import { AuthUser } from "../api/types";
import { sanitizeFileName, downloadBlob } from "../shared/files";
import { AUTH_UPPER_PATTERN, AUTH_LOWER_PATTERN, AUTH_DIGIT_PATTERN, AUTH_SYMBOL_PATTERN, AUTH_COMMON_WEAK_PASSWORDS } from "../shared/session";

type PasswordStrengthLevel = "weak" | "medium" | "strong";

type PasswordRuleStatus = {
  label: string;
  met: boolean;
};

function evaluatePasswordRules(
  password: string,
  username: string,
  email: string,
): { rules: PasswordRuleStatus[]; level: PasswordStrengthLevel; score: number; progress: number } {
  const trimmedUsername = username.trim().toLowerCase();
  const trimmedEmailLocal = email.trim().toLowerCase().split("@", 1)[0];
  const loweredPassword = password.toLowerCase();
  const lengthOk = password.length >= 12 && password.length <= 128;

  const rules: PasswordRuleStatus[] = [
    { label: "12+ characters", met: lengthOk },
    { label: "At least 1 uppercase letter", met: AUTH_UPPER_PATTERN.test(password) },
    { label: "At least 1 lowercase letter", met: AUTH_LOWER_PATTERN.test(password) },
    { label: "At least 1 number", met: AUTH_DIGIT_PATTERN.test(password) },
    { label: "At least 1 symbol", met: AUTH_SYMBOL_PATTERN.test(password) },
    { label: "No spaces", met: !/\s/.test(password) },
    {
      label: "Does not include username/email",
      met:
        (!trimmedUsername || !loweredPassword.includes(trimmedUsername)) &&
        (!trimmedEmailLocal || !loweredPassword.includes(trimmedEmailLocal)),
    },
    { label: "Not a common password", met: !AUTH_COMMON_WEAK_PASSWORDS.has(loweredPassword) },
  ];

  const score = rules.reduce((acc, rule) => acc + (rule.met ? 1 : 0), 0);
  const hasValue = password.length > 0;

  let level: PasswordStrengthLevel = "weak";
  if (!hasValue || score <= 4) {
    level = "weak";
  } else if (score <= 6) {
    level = "medium";
  } else {
    level = "strong";
  }

  const progress =
    level === "weak"
      ? hasValue
        ? 34
        : 0
      : level === "medium"
        ? 68
        : 100;

  return { rules, level, score, progress };
}

type RecoveryPacketContext = "account_created" | "password_reset";

type RecoveryPacket = {
  username: string;
  backupCode: string;
  context: RecoveryPacketContext;
};
function downloadRecoveryTxt(packet: RecoveryPacket): void {
  const lines = [
    "LightningBid Backup Recovery Code",
    "================================",
    `Username: ${packet.username}`,
    `Backup Code: ${packet.backupCode}`,
    `Issued: ${new Date().toLocaleString()}`,
    "",
    "Store this code in a secure place. Keep it private.",
    "Use this code to reset your password if you forget it.",
  ];
  downloadBlob(
    `lightningbid_backup_code_${sanitizeFileName(packet.username)}.txt`,
    new Blob([lines.join("\n")], { type: "text/plain;charset=utf-8" }),
  );
}

function escapePdfText(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
}

function buildSimplePdf(lines: string[]): Uint8Array {
  const encoder = new TextEncoder();
  const streamParts: string[] = ["BT", "/F1 12 Tf", "48 790 Td", "16 TL"];
  lines.forEach((line, index) => {
    if (index > 0) {
      streamParts.push("T*");
    }
    streamParts.push(`(${escapePdfText(line)}) Tj`);
  });
  streamParts.push("ET");
  const streamContent = `${streamParts.join("\n")}\n`;
  const streamLength = encoder.encode(streamContent).length;

  const objects = [
    "1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
    "2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n",
    "3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n",
    `4 0 obj\n<< /Length ${streamLength} >>\nstream\n${streamContent}endstream\nendobj\n`,
    "5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n",
  ];

  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [0];
  objects.forEach((obj) => {
    offsets.push(encoder.encode(pdf).length);
    pdf += obj;
  });

  const xrefOffset = encoder.encode(pdf).length;
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += "0000000000 65535 f \n";
  for (let i = 1; i < offsets.length; i += 1) {
    pdf += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;

  return encoder.encode(pdf);
}

function downloadRecoveryPdf(packet: RecoveryPacket): void {
  const lines = [
    "LightningBid Backup Recovery Code",
    "",
    `Username: ${packet.username}`,
    `Backup Code: ${packet.backupCode}`,
    `Issued: ${new Date().toLocaleString()}`,
    "",
    "Store this code in a secure place.",
    "Do not share it with anyone.",
  ];

  const pdfBytes = buildSimplePdf(lines);
  downloadBlob(
    `lightningbid_backup_code_${sanitizeFileName(packet.username)}.pdf`,
    new Blob([pdfBytes as unknown as BlobPart], { type: "application/pdf" }),
  );
}

function printRecoveryPacket(packet: RecoveryPacket): void {
  const printWindow = window.open("", "_blank", "noopener,noreferrer,width=760,height=900");
  if (!printWindow) {
    return;
  }
  const issuedText = new Date().toLocaleString();
  printWindow.document.write(`<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>LightningBid Backup Code</title>
    <style>
      body { font-family: Arial, sans-serif; margin: 32px; color: #102033; }
      h1 { margin: 0 0 12px; font-size: 20px; }
      .box { border: 1px solid #9fb7d4; border-radius: 10px; padding: 14px; }
      .code { font-size: 24px; letter-spacing: 1px; font-weight: 700; margin: 10px 0; }
      p { margin: 8px 0; }
    </style>
  </head>
  <body>
    <h1>LightningBid Backup Recovery Code</h1>
    <div class="box">
      <p><strong>Username:</strong> ${packet.username}</p>
      <p class="code">${packet.backupCode}</p>
      <p><strong>Issued:</strong> ${issuedText}</p>
      <p>Store this in a secure place and do not share it.</p>
    </div>
  </body>
</html>`);
  printWindow.document.close();
  printWindow.focus();
  printWindow.print();
}
type AuthNetworkNode = {
  x: number;
  y: number;
  r: number;
  delay: number;
  spark?: boolean;
};

const authNetworkNodes: AuthNetworkNode[] = [
  { x: 8, y: 18, r: 0.9, delay: 0.3 },
  { x: 16, y: 30, r: 0.7, delay: 1.1, spark: true },
  { x: 24, y: 16, r: 1.1, delay: 2.7 },
  { x: 31, y: 39, r: 0.8, delay: 1.6 },
  { x: 41, y: 22, r: 0.85, delay: 0.8 },
  { x: 50, y: 34, r: 1.25, delay: 2.1, spark: true },
  { x: 60, y: 18, r: 0.85, delay: 3.1 },
  { x: 67, y: 41, r: 0.75, delay: 1.4 },
  { x: 76, y: 27, r: 0.95, delay: 2.5 },
  { x: 88, y: 16, r: 1.05, delay: 0.2, spark: true },
  { x: 13, y: 58, r: 0.75, delay: 2.9 },
  { x: 27, y: 66, r: 1.15, delay: 1.2, spark: true },
  { x: 42, y: 55, r: 0.8, delay: 3.4 },
  { x: 56, y: 69, r: 0.95, delay: 2.2 },
  { x: 72, y: 61, r: 0.8, delay: 0.6 },
  { x: 86, y: 73, r: 1.2, delay: 1.9, spark: true },
];

const authNetworkEdges: Array<[number, number]> = [
  [0, 1],
  [1, 3],
  [2, 4],
  [4, 5],
  [5, 7],
  [6, 8],
  [8, 9],
  [3, 5],
  [5, 8],
  [10, 11],
  [11, 12],
  [12, 13],
  [13, 14],
  [14, 15],
  [3, 11],
  [5, 12],
  [7, 14],
  [8, 14],
];

const authStrikePaths: Array<{ points: string; delay: number }> = [
  { points: "12,4 18,16 15,16 24,33 20,33 31,55 27,55 35,74", delay: 0.5 },
  { points: "56,3 62,15 58,15 67,30 63,30 74,52 69,52 80,73", delay: 2.7 },
  { points: "83,7 88,18 85,18 92,34 88,34 95,54 91,54 97,74", delay: 4.3 },
];

export function AuthNetworkBackground() {
  return (
    <div className="auth-network-bg" aria-hidden="true">
      <svg className="auth-network-svg" viewBox="0 0 100 100" preserveAspectRatio="xMidYMid slice">
        <g className="auth-protection-layer">
          <polyline className="auth-roof-line" points="4,84 17,73 33,73 50,66 67,73 83,73 96,84" />
          <line className="auth-ground-line" x1="3" y1="89" x2="97" y2="89" />
          <line className="auth-terminal" x1="17" y1="73" x2="17" y2="66" />
          <line className="auth-terminal" x1="50" y1="66" x2="50" y2="58" />
          <line className="auth-terminal" x1="83" y1="73" x2="83" y2="66" />
          <line className="auth-down-conductor" x1="17" y1="73" x2="17" y2="89" />
          <line className="auth-down-conductor" x1="83" y1="73" x2="83" y2="89" />
        </g>

        {authNetworkEdges.map(([from, to], index) => (
          <line
            key={`line-${from}-${to}-${index}`}
            className="auth-network-line"
            x1={authNetworkNodes[from].x}
            y1={authNetworkNodes[from].y}
            x2={authNetworkNodes[to].x}
            y2={authNetworkNodes[to].y}
          />
        ))}
        {authNetworkNodes.map((node, index) => (
          <circle
            key={`node-${index}`}
            className={`auth-network-node${node.spark ? " spark" : ""}`}
            cx={node.x}
            cy={node.y}
            r={node.r}
            style={{ animationDelay: `${node.delay}s` }}
          />
        ))}
        {authStrikePaths.map((strike, index) => (
          <polyline
            key={`strike-${index}`}
            className="auth-lightning-strike"
            points={strike.points}
            style={{ animationDelay: `${strike.delay}s` }}
          />
        ))}
        {authStrikePaths.map((strike, index) => (
          <polyline
            key={`strike-core-${index}`}
            className="auth-lightning-strike core"
            points={strike.points}
            style={{ animationDelay: `${strike.delay}s` }}
          />
        ))}
      </svg>
    </div>
  );
}

export function AuthView({
  onAuthenticated,
  sessionNotice,
}: {
  onAuthenticated: (user: AuthUser) => void;
  sessionNotice?: string | null;
}) {
  const [mode, setMode] = useState<"signin" | "register" | "reset">("signin");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [backupCodeInput, setBackupCodeInput] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [recoveryPacket, setRecoveryPacket] = useState<RecoveryPacket | null>(null);
  const [pendingAuthUser, setPendingAuthUser] = useState<AuthUser | null>(null);

  const registerPasswordStrength = evaluatePasswordRules(password, username, email);
  const resetPasswordStrength = evaluatePasswordRules(newPassword, username, email);

  const authTitle =
    mode === "register" ? "Create Account" : mode === "reset" ? "Reset Password" : "Sign In";
  const authDescription =
    mode === "reset"
      ? "Use your backup recovery code to set a new password."
      : null;
  const sanitizeAuthUser = (user: AuthUser): AuthUser => ({
    user_id: user.user_id,
    username: user.username,
    access_token: user.access_token,
    token_type: user.token_type,
    expires_at: user.expires_at,
  });

  const clearAuthFeedback = () => {
    setError(null);
    setSuccess(null);
  };

  const switchMode = (nextMode: "signin" | "register" | "reset") => {
    setMode(nextMode);
    clearAuthFeedback();
    setRecoveryPacket(null);
    setPendingAuthUser(null);
    setPassword("");
    setBackupCodeInput("");
    setNewPassword("");
  };

  const handleContinueAfterBackupSaved = () => {
    if (pendingAuthUser) {
      onAuthenticated(sanitizeAuthUser(pendingAuthUser));
    }
    setRecoveryPacket(null);
    setPendingAuthUser(null);
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setSuccess(null);

    try {
      const trimmedUsername = username.trim();
      const trimmedEmail = email.trim();

      if (mode === "signin") {
        const user = await login({ username: trimmedUsername, password });
        setPassword("");
        onAuthenticated(sanitizeAuthUser(user));
        return;
      }

      if (mode === "register") {
        const user = await register({ username: trimmedUsername, email: trimmedEmail, password });
        setPassword("");

        if (user.backup_code) {
          setPendingAuthUser(sanitizeAuthUser(user));
          setRecoveryPacket({
            username: user.username,
            backupCode: user.backup_code,
            context: "account_created",
          });
          setSuccess("Account created. Save this backup code before continuing.");
          return;
        }

        onAuthenticated(sanitizeAuthUser(user));
        return;
      }

      const resetResult = await resetPasswordWithBackupCode({
        username: trimmedUsername,
        backup_code: backupCodeInput.trim().toUpperCase(),
        new_password: newPassword,
      });
      setBackupCodeInput("");
      setNewPassword("");
      if (resetResult.backup_code) {
        setRecoveryPacket({
          username: resetResult.username,
          backupCode: resetResult.backup_code,
          context: "password_reset",
        });
      }
      setSuccess("Password reset complete. Save your new backup code.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="auth-shell">
      <div className="auth-login-stack">
        <div className="auth-brand" aria-label="BidMotive">
          <p className="auth-brand-name">BidMotive</p>
          <p className="auth-brand-tagline">Automated bid creation</p>
        </div>
      <article className="panel auth-card">
        <h2>{authTitle}</h2>
        {authDescription ? <p>{authDescription}</p> : null}
        {sessionNotice ? <p className="auth-expired-note">{sessionNotice}</p> : null}

        {recoveryPacket ? (
          <div className="recovery-code-panel">
            <p className="recovery-code-title">
              {recoveryPacket.context === "account_created"
                ? "Backup code generated for your new account."
                : "Password reset complete. New backup code generated."}
            </p>
            <p className="recovery-code-username"><strong>User:</strong> {recoveryPacket.username}</p>
            <p className="recovery-code-value">{recoveryPacket.backupCode}</p>
            <p className="recovery-code-note">
              Save and print this code now. It is shown one time and should be kept private.
            </p>

            <div className="recovery-code-actions">
              <button
                className="nav-item"
                type="button"
                onClick={() => downloadRecoveryTxt(recoveryPacket)}
              >
                Save TXT
              </button>
              <button
                className="nav-item"
                type="button"
                onClick={() => downloadRecoveryPdf(recoveryPacket)}
              >
                Save PDF
              </button>
              <button
                className="nav-item"
                type="button"
                onClick={() => printRecoveryPacket(recoveryPacket)}
              >
                Print
              </button>
            </div>

            {recoveryPacket.context === "account_created" ? (
              <button
                className="nav-item primary-action"
                type="button"
                onClick={handleContinueAfterBackupSaved}
              >
                I Saved It, Continue
              </button>
            ) : (
              <button
                className="nav-item primary-action"
                type="button"
                onClick={() => switchMode("signin")}
              >
                Back to Sign In
              </button>
            )}
          </div>
        ) : (
          <>
            <form className="auth-form" onSubmit={submit}>
              <label>
                Username
                <input
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  autoComplete="username"
                  required
                />
              </label>

              {mode === "register" ? (
                <label>
                  Email
                  <input
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    autoComplete="email"
                    required
                  />
                </label>
              ) : null}

              {mode === "signin" || mode === "register" ? (
                <label>
                  Password
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoComplete={mode === "register" ? "new-password" : "current-password"}
                    required
                  />
                </label>
              ) : null}

              {mode === "reset" ? (
                <>
                  <label>
                    Backup Code
                    <input
                      value={backupCodeInput}
                      onChange={(e) => setBackupCodeInput(e.target.value.toUpperCase())}
                      placeholder="XXXX-XXXX-XXXX-XXXX"
                      autoComplete="off"
                      required
                    />
                  </label>
                  <label>
                    New Password
                    <input
                      type="password"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      autoComplete="new-password"
                      required
                    />
                  </label>
                </>
              ) : null}

              {mode === "register" || mode === "reset" ? (
                <p className="auth-password-helper">Use 12+ chars with upper/lower/number/symbol.</p>
              ) : null}

              {mode === "register" || mode === "reset" ? (
                <div className="password-strength-box">
                  <div className="password-strength-head">
                    <strong>Password strength</strong>
                    <span
                      className={`strength-tag ${
                        mode === "register" ? registerPasswordStrength.level : resetPasswordStrength.level
                      }`}
                    >
                      {(
                        mode === "register" ? registerPasswordStrength.level : resetPasswordStrength.level
                      ).replace(/^./, (char) => char.toUpperCase())}
                    </span>
                  </div>
                  <div className="password-strength-track" aria-hidden="true">
                    <div
                      className={`password-strength-fill ${
                        mode === "register" ? registerPasswordStrength.level : resetPasswordStrength.level
                      }`}
                      style={{
                        width: `${
                          mode === "register"
                            ? registerPasswordStrength.progress
                            : resetPasswordStrength.progress
                        }%`,
                      }}
                    />
                  </div>
                  <ul className="password-rules">
                    {(mode === "register"
                      ? registerPasswordStrength.rules
                      : resetPasswordStrength.rules
                    ).map((rule) => (
                      <li key={rule.label} className={rule.met ? "met" : "unmet"}>
                        <span aria-hidden="true">{rule.met ? "OK" : "X"}</span>
                        {rule.label}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}

              {error ? <p className="auth-error">{error}</p> : null}
              {success ? <p className="auth-success-note">{success}</p> : null}

              <button className="nav-item primary-action" type="submit" disabled={busy}>
                {busy
                  ? "Please wait..."
                  : mode === "register"
                    ? "Create Account"
                    : mode === "reset"
                      ? "Reset Password"
                      : "Sign In"}
              </button>
            </form>

            {mode === "signin" ? (
              <>
                <button
                  className="nav-item primary-action"
                  type="button"
                  onClick={() => switchMode("register")}
                  disabled={busy}
                >
                  Need an account? Create one
                </button>
                <button
                  className="nav-item primary-action"
                  type="button"
                  onClick={() => switchMode("reset")}
                  disabled={busy}
                >
                  Forgot password? Use backup code
                </button>
              </>
            ) : (
              <button
                className="nav-item primary-action"
                type="button"
                onClick={() => switchMode("signin")}
                disabled={busy}
              >
                Back to Sign In
              </button>
            )}
          </>
        )}

        <p className="auth-security-note">
          Passwords are bcrypt-hashed, sessions expire after inactivity, and backup codes are shown once.
        </p>
      </article>
      </div>
    </section>
  );
}
