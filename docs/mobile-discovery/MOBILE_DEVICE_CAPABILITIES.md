# Mobile Device Capabilities Assessment

> Discovery pack file. Evidence: `main` @ `1b43199`. Read-only. Labels: see [README](README.md).
> **Library names are candidates.** Each must be checked against the Expo SDK 58 documentation and on real devices before adoption (MOBILE-ENGINEERING.md:3: "subject to native capability checks"). Nothing below is installed. No compatibility claim here is verified on a device.

## Summary

| Capability | Existing | Value for textile ERP | Recommendation | POC? |
|---|---|---|---|---|
| Camera / photo capture | No | High (Smart Entry slips, quality defects, delivery proof) | Build later, if MD-01/MD-02 allow | Yes |
| Barcode / QR scanning | No | High (piece, roll, lot labels; stock lookup) | Build later, after the label format is known | **Yes** |
| Bluetooth printing (thermal, labels) | No | Medium (field challans, labels) | Requires proof of concept | **Yes** |
| Network / OS printing (AirPrint, Android Print) | No | Medium (print an invoice PDF) | Build with PDF outputs | Small POC |
| File access / download | No | High (PDF/Excel outputs) | Build with outputs | Small POC |
| Native share sheet | No | High (send invoice PDF on WhatsApp/email) | Build with outputs; audit each share | Small POC |
| PDF viewing | No | High (owner-approved printable requirement) | Build | Yes (large PDFs) |
| Push notifications | No | Medium–High (approvals, sync failure, report ready) | Build later (MD-07) | Yes |
| Local notifications | No | Low–Medium (reminders) | Later | No |
| Background tasks | No | Low (OS limits) | Avoid depending on them | — |
| Deep links | `expo-linking` installed; scheme `isolutions-erp` (app.json:5) | Medium (open a report or approval from a notification) | Extend; add universal/app links on the .com domain later | Small |
| Location | No | Low (no approved use) | Do not add | — |
| Biometric | No | Medium (app lock) | Owner decision MD-08 | Small |
| Device storage | SecureStore only | — | expo-sqlite when the cache is approved | Yes (encryption) |
| Haptics | expo-haptics installed (#56) | UX polish | Keep | — |

## Per-capability detail

| Capability | Candidate library | iOS | Android | Platform restrictions | Permissions | Background limits | Hardware | Testing | Recommended approach |
|---|---|---|---|---|---|---|---|---|---|
| Camera | expo-camera / expo-image-picker | Supported by OS | Supported by OS | iOS needs a usage-description string; denial must degrade gracefully | Camera, photo library (scoped) | Foreground only | Rear camera, autofocus | Low light, denied permission, low-end 3–4 GB RAM phones (MOBILE-ENGINEERING.md:11) | Capture → compress → upload via pre-signed URL (API-14); never store originals indefinitely |
| Barcode / QR | expo-camera barcode scanning (verify formats for SDK 58) | OS-level scanning available | OS-level scanning available | Format support differs per OS and library version; damaged textile labels and glare | Camera | Foreground only | Camera; optionally a Bluetooth HID scanner (types like a keyboard; no SDK needed) | Real labels from the client site: Code 128, QR, EAN, wrinkled or curved fabric labels | Scan → server lookup by canonical id (online). Support a hardware wedge scanner as an input field. **Label payload format must come from the Desktop ERP (MD-06)** |
| Bluetooth printing | No first-party Expo module; community modules need a development build | **BLE only** for typical apps; Bluetooth Classic accessories need Apple MFi | Bluetooth Classic (SPP) and BLE | Printer languages (ESC/POS, ZPL, TSPL) differ per model; pairing UX | Bluetooth (Android 12+ runtime permissions) | Foreground | Specific printer models | Only on the approved printer models (PRD: "no unverified printer compatibility claim") | POC with 1–2 printer models Mama names; otherwise use OS printing of PDFs |
| OS printing | expo-print (verify: print an existing PDF file) | AirPrint | Android Print Framework | Printer discovery is the OS's job; no silent printing | None | Foreground | Network/Wi-Fi printer | Real printers on site; A4 and the configured paper sizes | Print the **server-generated PDF**; never re-layout the invoice on the phone |
| File download | expo-file-system | App sandbox | App-specific storage; MediaStore for user export | Android scoped storage; iOS Files app needs explicit export | None for the sandbox | Downloads interrupted when backgrounded | Storage space | Low storage, interrupted download, 20+ MB PDF | Download to the sandbox, checksum, open in the viewer; export only by explicit user action |
| Share sheet | expo-sharing / RN Share | UIActivityViewController | ACTION_SEND intent | Cannot force a target app; WhatsApp is chosen by the user | None | — | — | WhatsApp, Gmail, Drive targets | Share the file plus an audit event; central WhatsApp API is a separate F09 feature |
| PDF viewing | Native viewer via WebView/QuickLook, or a PDF component (needs a development build) | QuickLook/PDFKit available | No built-in in-app viewer; options are a WebView/PDF.js, a native module, or an external intent | Large PDFs and memory on low-end Android | None | — | — | 1 page invoice to 200-page ledger; pinch zoom; dark mode | POC (see Reporting doc) |
| Push | expo-notifications + FCM (Android) + APNs (iOS) | APNs; needs a paid Apple developer account and user consent | FCM; Android 13+ runtime notification permission | Delivery not guaranteed; no business data in the payload | Notifications | Silent pushes throttled by the OS | — | Kill state, Doze, DND | Payload = id only; the app fetches details after auth. Purchase/vendor approval needed for any paid push service |
| Background tasks | expo-background-task (verify) | BGTaskScheduler: OS decides when | WorkManager: deferrable | Never guaranteed timing | — | Strict | — | — | Do not rely on background sync for correctness; sync on foreground and on pull-to-refresh |
| Deep links | expo-linking (installed), expo-router | Universal links need domain association | App links need assetlinks.json | Domain verification on isolutionsaiii.com (DNS/hosting change needs approval) | — | — | — | Cold and warm start, logged-out redirect | Custom scheme now; universal links after domain approval |
| Biometric | expo-local-authentication (verify) | Face ID / Touch ID | Fingerprint / face (class 3 for strong) | Must fall back to the device passcode | Face ID usage string | — | Sensor | Enrol/unenrol, lockout | Gate access to the stored session; never stores the password |

## Capabilities not recommended
Location tracking, contacts access, SMS reading, always-on background sync, and NFC (no approved use case; revisit if the textile labels move to NFC tags).
