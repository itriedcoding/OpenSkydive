// OpenSkydive menu-bar app for macOS.
//
// A small AppKit wrapper that:
//   * lives in the menu bar (no Dock icon),
//   * starts the Node API server and the Python desktop bridge with one
//     per-launch bridge token,
//   * shows OpenSkydive in a WebKit panel,
//   * registers a system-wide shortcut (default Option+Command+O) to toggle
//     the panel from any app.
//
// Build with macos/build.sh. Requires macOS 13+.

import AppKit
import Carbon.HIToolbox
import Security
import WebKit

struct ShortcutPreset {
    let title: String
    let keyCode: UInt32
    let modifiers: UInt32
}

final class AppDelegate: NSObject, NSApplicationDelegate, NSMenuDelegate, NSWindowDelegate, WKNavigationDelegate {
    private static let shortcutDefaultsKey = "globalShortcutIndex"

    private let shortcuts: [ShortcutPreset] = [
        ShortcutPreset(title: "Option + Command + O", keyCode: UInt32(kVK_ANSI_O), modifiers: UInt32(cmdKey | optionKey)),
        ShortcutPreset(title: "Control + Option + O", keyCode: UInt32(kVK_ANSI_O), modifiers: UInt32(controlKey | optionKey)),
        ShortcutPreset(title: "Option + Command + Space", keyCode: UInt32(kVK_Space), modifiers: UInt32(cmdKey | optionKey)),
        ShortcutPreset(title: "Control + Option + Space", keyCode: UInt32(kVK_Space), modifiers: UInt32(controlKey | optionKey)),
    ]

    private var statusItem: NSStatusItem!
    private var statusMenu: NSMenu!
    private var toggleItem: NSMenuItem!
    private var serverItem: NSMenuItem!
    private var bridgeItem: NSMenuItem!
    private var shortcutItems: [NSMenuItem] = []

    private var panel: NSPanel!
    private var webView: WKWebView!
    private var webViewLoaded = false

    private var serverProcess: Process?
    private var bridgeProcess: Process?
    private var logHandle: FileHandle?
    private var bridgeToken = ""
    private var servicesRunning = false
    private var serverReady = false
    private var isQuitting = false

    private var hotKeyRef: EventHotKeyRef?
    private var hotKeyHandlerRef: EventHandlerRef?
    private var currentShortcutIndex = 0

    private var port: Int {
        if let raw = ProcessInfo.processInfo.environment["OPENSKYDIVE_PORT"], let value = Int(raw), value > 0 {
            return value
        }
        return 3000
    }

    private var bridgePort: Int {
        if let raw = ProcessInfo.processInfo.environment["BRIDGE_PORT"], let value = Int(raw), value > 0 {
            return value
        }
        return 8765
    }

    private var appRoot: URL {
        let env = ProcessInfo.processInfo.environment
        if let custom = env["OPENSKYDIVE_HOME"], !custom.isEmpty {
            return URL(fileURLWithPath: (custom as NSString).expandingTildeInPath, isDirectory: true)
        }
        if let resources = Bundle.main.resourceURL {
            let bundled = resources.appendingPathComponent("app", isDirectory: true)
            if FileManager.default.fileExists(atPath: bundled.appendingPathComponent("server/index.js").path) {
                return bundled
            }
        }
        return URL(fileURLWithPath: FileManager.default.currentDirectoryPath, isDirectory: true)
    }

    private var appURL: URL {
        URL(string: "http://127.0.0.1:\(port)")!
    }

    private var logFileURL: URL {
        let dir = URL(fileURLWithPath: NSHomeDirectory(), isDirectory: true)
            .appendingPathComponent(".openskydive", isDirectory: true)
        return dir.appendingPathComponent("menubar.log")
    }

    // MARK: - Lifecycle

    func applicationDidFinishLaunching(_ notification: Notification) {
        let saved = UserDefaults.standard.integer(forKey: Self.shortcutDefaultsKey)
        currentShortcutIndex = (saved >= 0 && saved < shortcuts.count) ? saved : 0
        buildStatusItem()
        buildPanel()
        installHotKey()
        startServices()
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool {
        false
    }

    func applicationWillTerminate(_ notification: Notification) {
        isQuitting = true
        stopServices()
        if let ref = hotKeyRef {
            UnregisterEventHotKey(ref)
            hotKeyRef = nil
        }
        if let handler = hotKeyHandlerRef {
            RemoveEventHandler(handler)
            hotKeyHandlerRef = nil
        }
    }

    // MARK: - Status item and menu

    private func buildStatusItem() {
        statusItem = NSStatusBar.system.statusItem(withLength: NSStatusItem.squareLength)
        if let button = statusItem.button {
            if let image = NSImage(systemSymbolName: "sparkles", accessibilityDescription: "OpenSkydive") {
                image.isTemplate = true
                button.image = image
            } else {
                button.title = "OS"
            }
            button.toolTip = "OpenSkydive"
        }

        let menu = NSMenu()
        menu.delegate = self
        menu.autoenablesItems = false

        toggleItem = NSMenuItem(title: "Show OpenSkydive", action: #selector(togglePanel), keyEquivalent: "")
        toggleItem.target = self
        menu.addItem(toggleItem)

        let browserItem = NSMenuItem(title: "Open in Default Browser", action: #selector(openInBrowser), keyEquivalent: "")
        browserItem.target = self
        menu.addItem(browserItem)

        menu.addItem(.separator())

        serverItem = NSMenuItem(title: "Server: starting...", action: nil, keyEquivalent: "")
        serverItem.isEnabled = false
        menu.addItem(serverItem)

        bridgeItem = NSMenuItem(title: "Bridge: starting...", action: nil, keyEquivalent: "")
        bridgeItem.isEnabled = false
        menu.addItem(bridgeItem)

        let restartItem = NSMenuItem(title: "Restart Services", action: #selector(restartServices), keyEquivalent: "")
        restartItem.target = self
        menu.addItem(restartItem)

        let logItem = NSMenuItem(title: "Open Log File", action: #selector(openLog), keyEquivalent: "")
        logItem.target = self
        menu.addItem(logItem)

        menu.addItem(.separator())

        let shortcutMenu = NSMenu()
        for (index, preset) in shortcuts.enumerated() {
            let item = NSMenuItem(title: preset.title, action: #selector(selectShortcut(_:)), keyEquivalent: "")
            item.target = self
            item.tag = index
            shortcutMenu.addItem(item)
            shortcutItems.append(item)
        }
        let shortcutRoot = NSMenuItem(title: "Global Shortcut", action: nil, keyEquivalent: "")
        shortcutRoot.submenu = shortcutMenu
        menu.addItem(shortcutRoot)

        menu.addItem(.separator())

        let quitItem = NSMenuItem(title: "Quit OpenSkydive", action: #selector(quit), keyEquivalent: "q")
        quitItem.target = self
        menu.addItem(quitItem)

        statusMenu = menu
        statusItem.menu = menu
        refreshMenu()
    }

    func menuWillOpen(_ menu: NSMenu) {
        refreshMenu()
    }

    private func refreshMenu() {
        let preset = shortcuts[currentShortcutIndex]
        let symbol = Self.symbol(for: preset)
        toggleItem.title = panel?.isVisible == true ? "Hide OpenSkydive (\(symbol))" : "Show OpenSkydive (\(symbol))"
        for (index, item) in shortcutItems.enumerated() {
            item.state = index == currentShortcutIndex ? .on : .off
        }
        if serverProcess?.isRunning == true {
            serverItem.title = "Server: running on port \(port)"
        } else {
            serverItem.title = "Server: stopped"
        }
        if bridgeProcess?.isRunning == true {
            bridgeItem.title = "Bridge: running on port \(bridgePort)"
        } else {
            bridgeItem.title = "Bridge: stopped"
        }
    }

    private static func symbol(for preset: ShortcutPreset) -> String {
        var text = ""
        if preset.modifiers & UInt32(controlKey) != 0 { text += "⌃" }
        if preset.modifiers & UInt32(optionKey) != 0 { text += "⌥" }
        if preset.modifiers & UInt32(cmdKey) != 0 { text += "⌘" }
        if preset.modifiers & UInt32(shiftKey) != 0 { text += "⇧" }
        text += preset.keyCode == UInt32(kVK_Space) ? "Space" : "O"
        return text
    }

    // MARK: - Panel and web view

    private func buildPanel() {
        let frame = NSRect(x: 0, y: 0, width: 1180, height: 800)
        panel = NSPanel(
            contentRect: frame,
            styleMask: [.titled, .closable, .resizable, .miniaturizable],
            backing: .buffered,
            defer: false
        )
        panel.title = "OpenSkydive"
        panel.minSize = NSSize(width: 720, height: 560)
        panel.isReleasedWhenClosed = false
        panel.level = .floating
        panel.hidesOnDeactivate = false
        panel.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary]
        panel.delegate = self
        panel.center()

        let configuration = WKWebViewConfiguration()
        configuration.websiteDataStore = .default()
        webView = WKWebView(frame: frame, configuration: configuration)
        webView.autoresizingMask = [.width, .height]
        webView.navigationDelegate = self
        webView.allowsBackForwardNavigationGestures = true
        panel.contentView = webView
    }

    private func loadApp() {
        guard serverReady else { return }
        let url = appURL
        if webViewLoaded, webView.url?.host == url.host, webView.url?.port == url.port {
            webView.reload()
        } else {
            webView.load(URLRequest(url: url))
            webViewLoaded = true
        }
    }

    private func showPanel() {
        loadApp()
        panel.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
        refreshMenu()
    }

    @objc func togglePanel() {
        if panel.isVisible {
            panel.orderOut(nil)
        } else {
            showPanel()
        }
        refreshMenu()
    }

    @objc func openInBrowser() {
        NSWorkspace.shared.open(appURL)
    }

    func windowShouldClose(_ sender: NSWindow) -> Bool {
        sender.orderOut(nil)
        refreshMenu()
        return false
    }

    // MARK: - Global shortcut (Carbon hot key, works in every app)

    private func installHotKey() {
        if let ref = hotKeyRef {
            UnregisterEventHotKey(ref)
            hotKeyRef = nil
        }

        var eventType = EventTypeSpec(
            eventClass: OSType(kEventClassKeyboard),
            eventKind: UInt32(kEventHotKeyPressed)
        )
        if hotKeyHandlerRef == nil {
            let userData = Unmanaged.passUnretained(self).toOpaque()
            InstallEventHandler(
                GetApplicationEventTarget(),
                { _, _, userData -> OSStatus in
                    guard let userData else { return noErr }
                    let delegate = Unmanaged<AppDelegate>.fromOpaque(userData).takeUnretainedValue()
                    DispatchQueue.main.async {
                        delegate.togglePanel()
                    }
                    return noErr
                },
                1,
                &eventType,
                userData,
                &hotKeyHandlerRef
            )
        }

        let preset = shortcuts[currentShortcutIndex]
        let hotKeyID = EventHotKeyID(signature: OSType(0x4F534B44), id: 1) // 'OSKD'
        let status = RegisterEventHotKey(
            preset.keyCode,
            preset.modifiers,
            hotKeyID,
            GetApplicationEventTarget(),
            0,
            &hotKeyRef
        )
        if status != noErr {
            NSLog("OpenSkydive: could not register global shortcut (status %d)", status)
        }
    }

    @objc func selectShortcut(_ sender: NSMenuItem) {
        let index = sender.tag
        guard index >= 0, index < shortcuts.count else { return }
        currentShortcutIndex = index
        UserDefaults.standard.set(index, forKey: Self.shortcutDefaultsKey)
        installHotKey()
        refreshMenu()
    }

    // MARK: - Services (API server + desktop bridge)

    private func makeBridgeToken() -> String {
        var bytes = [UInt8](repeating: 0, count: 32)
        let status = SecRandomCopyBytes(kSecRandomDefault, bytes.count, &bytes)
        if status != errSecSuccess {
            return UUID().uuidString.replacingOccurrences(of: "-", with: "")
                + UUID().uuidString.replacingOccurrences(of: "-", with: "")
        }
        return Data(bytes)
            .base64EncodedString()
            .replacingOccurrences(of: "+", with: "-")
            .replacingOccurrences(of: "/", with: "_")
            .replacingOccurrences(of: "=", with: "")
    }

    private func openLogHandle() -> FileHandle? {
        let file = logFileURL
        try? FileManager.default.createDirectory(
            at: file.deletingLastPathComponent(),
            withIntermediateDirectories: true
        )
        if !FileManager.default.fileExists(atPath: file.path) {
            FileManager.default.createFile(atPath: file.path, contents: nil)
        }
        guard let handle = try? FileHandle(forWritingTo: file) else { return nil }
        _ = try? handle.seekToEnd()
        return handle
    }

    private func shellPath() -> String {
        var parts = ["/opt/homebrew/bin", "/usr/local/bin", "/usr/bin", "/bin", "/usr/sbin", "/sbin"]
        if let existing = ProcessInfo.processInfo.environment["PATH"], !existing.isEmpty {
            parts.append(existing)
        }
        return parts.joined(separator: ":")
    }

    private func launch(_ executable: String, _ arguments: [String], environment: [String: String]) -> Process? {
        let process = Process()
        process.executableURL = URL(fileURLWithPath: executable)
        process.arguments = arguments
        process.currentDirectoryURL = appRoot
        process.environment = environment
        if let handle = logHandle {
            process.standardOutput = handle
            process.standardError = handle
        }
        do {
            try process.run()
            return process
        } catch {
            NSLog("OpenSkydive: could not start %@: %@", executable, error.localizedDescription)
            return nil
        }
    }

    private func startServices() {
        guard !servicesRunning else { return }
        let root = appRoot
        let serverScript = root.appendingPathComponent("server/index.js")
        let bridgeScript = root.appendingPathComponent("bridge/skydive_bridge.py")
        guard FileManager.default.fileExists(atPath: serverScript.path),
              FileManager.default.fileExists(atPath: bridgeScript.path) else {
            presentAlert(
                title: "OpenSkydive files are missing",
                message: "The app bundle does not contain server/index.js and bridge/skydive_bridge.py. Rebuild it with macos/build.sh."
            )
            return
        }

        servicesRunning = true
        serverReady = false
        bridgeToken = makeBridgeToken()
        logHandle = openLogHandle()

        var environment = ProcessInfo.processInfo.environment
        environment["PATH"] = shellPath()
        // One fresh token for this launch. The bridge requires it on every call,
        // and the server sends it in X-Bridge-Token.
        environment["BRIDGE_TOKEN"] = bridgeToken
        environment["BRIDGE_URL"] = "http://127.0.0.1:\(bridgePort)"
        environment["BRIDGE_PORT"] = String(bridgePort)
        environment["PORT"] = String(port)

        bridgeProcess = launch("/usr/bin/env", ["python3", bridgeScript.path, "--port", "\(bridgePort)"], environment: environment)
        serverProcess = launch("/usr/bin/env", ["node", serverScript.path], environment: environment)

        bridgeProcess?.terminationHandler = { [weak self] _ in
            DispatchQueue.main.async {
                guard let self, !self.isQuitting else { return }
                self.refreshMenu()
            }
        }
        serverProcess?.terminationHandler = { [weak self] _ in
            DispatchQueue.main.async {
                guard let self, !self.isQuitting else { return }
                self.refreshMenu()
            }
        }

        waitForServer(attempt: 0)
        refreshMenu()
    }

    private func stopServices() {
        servicesRunning = false
        serverReady = false
        for process in [serverProcess, bridgeProcess] {
            if let process, process.isRunning {
                process.terminate()
            }
        }
        serverProcess = nil
        bridgeProcess = nil
        try? logHandle?.close()
        logHandle = nil
    }

    @objc func restartServices() {
        stopServices()
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.4) { [weak self] in
            self?.startServices()
        }
    }

    private func waitForServer(attempt: Int) {
        guard servicesRunning else { return }
        let healthURL = URL(string: "http://127.0.0.1:\(port)/api/health")!
        var request = URLRequest(url: healthURL)
        request.timeoutInterval = 1.0
        request.cachePolicy = .reloadIgnoringLocalAndRemoteCacheData

        URLSession.shared.dataTask(with: request) { [weak self] _, response, _ in
            guard let self else { return }
            let ok = (response as? HTTPURLResponse)?.statusCode == 200
            DispatchQueue.main.async {
                guard self.servicesRunning else { return }
                if ok {
                    self.serverReady = true
                    self.refreshMenu()
                    self.showPanel()
                } else if attempt < 40 {
                    DispatchQueue.main.asyncAfter(deadline: .now() + 0.4) {
                        self.waitForServer(attempt: attempt + 1)
                    }
                } else {
                    self.presentAlert(
                        title: "OpenSkydive server did not start",
                        message: "Check that Node.js 20 or newer is installed, then read the log file at \(self.logFileURL.path)."
                    )
                    self.showPanel()
                }
            }
        }.resume()
    }

    private func presentAlert(title: String, message: String) {
        let alert = NSAlert()
        alert.messageText = title
        alert.informativeText = message
        alert.alertStyle = .warning
        alert.addButton(withTitle: "OK")
        alert.runModal()
    }

    @objc func openLog() {
        if !FileManager.default.fileExists(atPath: logFileURL.path) {
            _ = openLogHandle()?.close()
        }
        NSWorkspace.shared.open(logFileURL)
    }

    @objc func quit() {
        NSApp.terminate(nil)
    }
}

@main
struct OpenSkydiveMenuBar {
    static func main() {
        let app = NSApplication.shared
        let delegate = AppDelegate()
        app.delegate = delegate
        app.setActivationPolicy(.accessory)
        app.run()
    }
}
