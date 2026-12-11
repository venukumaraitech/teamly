# Signing and store releases

Teamly builds without any signing setup. Unsigned installers work, but Windows SmartScreen and macOS Gatekeeper warn people before they open them. This guide turns signing on, one platform at a time. The release workflow (`.github/workflows/release.yml`) notices the keys on its own: add them and the next release is signed.

Add every value below under **GitHub → repository → Settings → Secrets and variables → Actions**. Put secrets on the **Secrets** tab and plain settings on the **Variables** tab, using the names exactly as written.

You do the identity checks yourself (Microsoft, Apple and Azure all verify a real person or company). Nothing in this repository can do them for you.

---

## Windows option 1: Microsoft Store (recommended, free signing)

The Store signs the package for you, so you need no certificate, and people who install from the Store see no warning.

1. Sign up as a developer at **Partner Center** (partner.microsoft.com → Apps and games). Individual accounts are free; company accounts need a company check.
2. Choose **Apps and games → New product → MSIX or PWA app** and reserve the name **Teamly** (or the name you want).
3. Open **Product management → Product identity** and copy three values:

   | Partner Center field | Repository **variable** |
   | --- | --- |
   | Package/Identity/Name | `STORE_IDENTITY_NAME` |
   | Package/Identity/Publisher (starts with `CN=`) | `STORE_PUBLISHER` |
   | Package/Properties/PublisherDisplayName | `STORE_PUBLISHER_DISPLAY_NAME` |

4. Publish a GitHub release. The Windows job then also builds `dist/Teamly <version>.appx` and attaches it to the release.
5. In Partner Center, start a **submission**, upload that `.appx` under **Packages**, fill in the store listing (the tile images are in `build/appx/`), set the age rating, and submit it for certification. Certification usually takes 1–3 working days.

To build the package on your own computer instead, run:

```powershell
npx electron-builder --win appx --publish never "-c.appx.identityName=<Name>" "-c.appx.publisher=<CN=...>" "-c.appx.publisherDisplayName=<Display name>"
```

Teamly needs to run code and reach your local network. When certification asks about these, describe it as an AI assistant that runs tools the user approves.

## Windows option 2: Azure Artifact Signing (signed `.exe` installer)

Use this to sign the `.exe` installer you hand out outside the Store. It costs a small monthly fee.

1. In the Azure portal, create an **Artifact Signing** account (formerly called Trusted Signing). Write down its region endpoint, such as `https://eus.codesigning.azure.net`.
2. Inside the account, complete **Identity validation** (individual or organisation). This is the step you do yourself.
3. Create a **Certificate profile** of type *Public Trust*.
4. In **Microsoft Entra ID → App registrations**, register an app (for example `teamly-release`) and create a client secret for it.
5. On the signing account, open **Access control (IAM)** and give that app the role **Artifact Signing Certificate Profile Signer**.
6. Add these to the repository:

   | Type | Name | Value |
   | --- | --- | --- |
   | Secret | `AZURE_TENANT_ID` | Directory (tenant) ID |
   | Secret | `AZURE_CLIENT_ID` | The app registration's client ID |
   | Secret | `AZURE_CLIENT_SECRET` | The client secret value |
   | Variable | `AZURE_SIGNING_ENDPOINT` | The region endpoint from step 1 |
   | Variable | `AZURE_SIGNING_ACCOUNT` | The signing account name |
   | Variable | `AZURE_CERT_PROFILE` | The certificate profile name |
   | Variable | `AZURE_PUBLISHER_NAME` | The publisher name on the certificate (the validated name) |

## Windows option 3: your own certificate

If you already have an OV or EV code-signing certificate as a `.pfx` file:

| Type | Name | Value |
| --- | --- | --- |
| Secret | `WIN_CSC_LINK` | The `.pfx` file as base64 (see below) |
| Secret | `WIN_CSC_KEY_PASSWORD` | Its password |

If Azure is set up too, the workflow uses Azure.

---

## macOS: Developer ID and notarization

1. Join the **Apple Developer Program** (developer.apple.com, US$99 a year). Apple checks your identity.
2. In **Certificates, Identifiers & Profiles**, create a **Developer ID Application** certificate. Install it in Keychain Access on a Mac, then export it with its private key as a `.p12` file and set a password.
3. At appleid.apple.com → **Sign-In and Security → App-Specific Passwords**, create a password for notarization.
4. Find your **Team ID** on the Membership page.
5. Add these to the repository:

   | Type | Name | Value |
   | --- | --- | --- |
   | Secret | `MAC_CSC_LINK` | The `.p12` file as base64 |
   | Secret | `MAC_CSC_KEY_PASSWORD` | The `.p12` password |
   | Secret | `APPLE_ID` | Your Apple Account email |
   | Secret | `APPLE_APP_SPECIFIC_PASSWORD` | The password from step 3 |
   | Secret | `APPLE_TEAM_ID` | The 10-character Team ID |

The app uses the hardened runtime with the entitlements in `build/entitlements.mac.plist`, which allow the JIT and native modules (SQLite, the local embedding model) that Teamly needs. If the certificate is present but the Apple login is not, the build is signed but not notarized, and the workflow warns about it.

To turn a certificate file into base64:

```powershell
[Convert]::ToBase64String([IO.File]::ReadAllBytes("C:\path\to\certificate.p12")) | Set-Clipboard
```

Paste the clipboard contents as the secret value. Delete any copy of the certificate you don't need.

---

## Linux

AppImage and `.deb` packages are not signed. Nothing needs setting up.

## Releasing

1. Update `version` in `package.json` and commit.
2. On GitHub, create a release with a tag such as `v0.2.0` and publish it.
3. The **Release** workflow builds every platform and attaches the installers to the release. Each job's log prints `Signed: yes (...)` or a warning that the installer is unsigned.

## Checking a signature

- **Windows:** right-click the `.exe` → **Properties → Digital Signatures**, or run `Get-AuthenticodeSignature "Teamly Setup.exe"`.
- **macOS:** run `codesign --verify --deep --strict -v /Applications/Teamly.app` and `spctl -a -vv /Applications/Teamly.app`. The second command should say "Notarized Developer ID".
