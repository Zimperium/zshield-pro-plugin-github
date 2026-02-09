# zshield-pro-plugin-github

GitHub Action to protect mobile application binaries using **Zimperium zShield Pro**.

zShield Pro is part of the [Zimperium MAPS](https://www.zimperium.com/mobile-app-protection/) Suite. The suite provides mobile app teams with centralized threat visibility and comprehensive in-app protection from development through runtime. It combines both inside-out and outside-in security approaches to help organizations build compliant, secure, and resilient mobile apps.

Using this action to integrate zShield Pro into CI/CD pipelines allows mobile application development teams to harden application binaries and embed runtime protection automatically as part of their build process.

---

## Pre-requisites

A Zimperium Console account with a **zShield Pro (MAPS)** license is required.

In your console, navigate to **Account Management → Authorizations** and generate a new API key with permissions required for zShield Pro protection operations.

The following permissions are required:

- App Protections - View
- App Protections - Manage


The generated credentials will provide:

- Client ID  
- Client Secret  

These are required for authenticating API calls from GitHub Actions.

---

## Build

This project is implemented as a standard GitHub Action.

No local build is required to consume the action from GitHub Marketplace.

For contributors, the action can be tested locally using standard Node.js tooling or GitHub Action runners.

---

## Installation

The easiest way to use this action is directly from the GitHub Marketplace.

Example:

```yaml
- uses: zimperium/zshield-pro-action@v0.1.0
```

No manual installation steps are required.

---

## Configuration

### Global Configuration

Configuration is performed using GitHub Actions inputs and GitHub Secrets / Variables.

It is recommended to configure credentials at the repository or organization level using:

Repository → Settings → Secrets and Variables → Actions

---

### Zimperium Server URL Endpoint

Root URL of your Zimperium console.

Examples:

```
https://ziap.zimperium.com
https://zc202.zimperium.com
```

Provided as:

```yaml
console_url: https://ziap.zimperium.com
```

---

### Client ID

From the **Authorizations** section when generating your API key.

Provided as a GitHub Variable:

```yaml
client_id: ${{ vars.Z_CLIENT_ID }}
```

---

### Client Secret

From the **Authorizations** section when generating your API key.

Provided as a GitHub Secret:

```yaml
client_secret: ${{ secrets.Z_CLIENT_SECRET }}
```

---

### Per-workflow Configuration

In your workflow YAML, add a step using the zShield Pro action:

```yaml
- name: Protect App with zShield Pro
  uses: zimperium/zshield-pro-action@v0.1.0
  timeout-minutes: 60
  with:
    console_url: https://ziap.zimperium.com
    client_id: ${{ vars.Z_CLIENT_ID }}
    client_secret: ${{ secrets.Z_CLIENT_SECRET }}
    app_file: ./app-release.apk
    team_name: Apps
    group_name: Default Group
```

---

### App File

Path to the mobile application binary to be protected.

Supported formats:

- Android: APK, AAB  
- iOS: xcarchive  

Only a single file is processed per action execution.

---

### Team Name

Team to associate the application with.

If no team name is provided or the team cannot be found, the application is assigned to the **Default** team.

**Note:**  
Changing team assignment requires additional API permissions:

- Common - Teams - Manage  
- zShield Apps - Manage  

---

### Group Name

Policy group to use for protection.

Resolution order:

1. Team-scoped group
2. Global group

If no matching group is found, the action fails with an error.

---

## Protection Policy

If no policy override is supplied, the action applies a CI-safe default protection policy that enables:

- Code hardening
- Encryption
- Runtime protection (zDefend embedded)
- Auto scan after protection

```json
{
  "description": "CI zShield Pro protection",
  "signatureVerification": false,
  "staticDexEncryption": true,
  "resourceEncryption": true,
  "metadataEncryption": true,
  "codeObfuscation": false,
  "runtimeProtection": true,
  "autoScanBuild": true
}
```

---

### Inline Policy Override (Recommended for Demos)

You may override the default policy inline using `app_protection_request`:

```yaml
- name: Protect with zShield Pro
  uses: zimperium/zshield-pro-action@v0.1.0
  with:
    console_url: https://zc202.zimperium.com
    client_id: ${{ vars.Z_CLIENT_ID }}
    client_secret: ${{ secrets.Z_CLIENT_SECRET }}
    app_file: app-release.apk
    team_name: Apps
    group_name: Default Group
    app_protection_request: |
      {
        "description": "Demo CI policy",
        "runtimeProtection": true,
        "autoScanBuild": true
      }
```

Inline JSON is ideal for demos and quick experimentation.

---

### File-Based Policy Override (Recommended for Production)

For larger or platform-specific policies, use a file:

```yaml
- name: Protect with zShield Pro
  uses: zimperium/zshield-pro-action@v0.1.0
  with:
    console_url: https://zc202.zimperium.com
    client_id: ${{ vars.Z_CLIENT_ID }}
    client_secret: ${{ secrets.Z_CLIENT_SECRET }}
    app_file: app-release.apk
    team_name: Apps
    group_name: Default Group
    app_protection_request_file: .github/zshield-policy.json
```

This approach is recommended for production pipelines and complex configurations.

---

### Policy Precedence

1. Inline policy  
2. File policy  
3. Built-in default policy  

---

## Outputs

| Output | Description |
|------|------------|
| `build_id` | zShield Pro build identifier |
| `protected_file` | Path to the protected application binary |

Example usage:

```yaml
- name: Upload protected app
  uses: actions/upload-artifact@v4
  with:
    name: protected-app
    path: ${{ steps.zshield.outputs.protected_file }}
```

---

## Runtime Protection

zShield Pro embeds **zDefend runtime protection** into the protected binary.

This means the output application:

- Detects rooted or compromised devices
- Detects tampering and hooking
- Enforces runtime security policies
- Sends telemetry to zConsole

The protected binary can be installed directly for runtime demos or production testing.

---

## Using with zScan

The protected output can be uploaded to zScan for verification:

```yaml
- name: Run Zimperium zScan
    uses: zimperium/zscanmarketplace@v1.4
    timeout-minutes: 60
    with:
        console_url: https://zc202.zimperium.com
        client_id: <Paste CLIENT_ID here or use a GitHub variable>
        client_secret: ${{ secrets.ZSCAN_CLIENT_SECRET }}
        app_file: <apk path>
        team_name: Default
```

This enables before / after security comparisons.
- [Zimperium zScan Plugin](https://github.com/Zimperium/zScanMarketplace)


---

## References

- [Zimperium MAPS](https://www.zimperium.com/mobile-app-protection/)
- [GitHub Actions Documentation](https://docs.github.com/en/actions)
- [Managing GitHub Secrets](https://docs.github.com/en/actions/security-guides/encrypted-secrets)

---

## License

This plugin is licensed under the MIT License. By using this plugin, you agree to the following terms:

```text
MIT License

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

---

## Enhancements

Submitting improvements to the action is welcomed and all pull requests will be reviewed by Zimperium prior to approval.
