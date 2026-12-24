"""NERO 离线示教器的可选桌面入口，与浏览器版共用本地 HTML。"""

from pathlib import Path
import sys

try:
    from PySide6.QtCore import Qt, QStandardPaths, QTimer, QUrl
    from PySide6.QtWidgets import QApplication, QFileDialog, QMainWindow, QMessageBox
    from PySide6.QtWebEngineCore import (
        QWebEngineDownloadRequest, QWebEnginePage, QWebEngineProfile,
        QWebEngineSettings, QWebEngineUrlRequestInterceptor,
    )
    from PySide6.QtWebEngineWidgets import QWebEngineView
except ImportError as exc:
    raise SystemExit(
        f"无法加载 Qt 桌面组件（{exc}）。\n"
        "可直接双击 NERO_V1.0.html，或先运行 "
        "python -m pip install -r desktop_requirements.txt"
    ) from None

ENTRY = Path(__file__).resolve().with_name("NERO_V1.0.html")
ENTRY_URL = QUrl.fromLocalFile(str(ENTRY))


def documents():
    return QStandardPaths.writableLocation(QStandardPaths.StandardLocation.DocumentsLocation)


class OfflineOnly(QWebEngineUrlRequestInterceptor):
    """本地单页已嵌入图像和脚本，仅允许主文件与内存数据。"""

    def interceptRequest(self, info):
        url = info.requestUrl()
        if url != ENTRY_URL and url.scheme() not in ("data", "blob"):
            info.block(True)


class LocalPage(QWebEnginePage):
    def acceptNavigationRequest(self, url, kind, is_main_frame):
        return is_main_frame and url == ENTRY_URL

    def chooseFiles(self, mode, old_files, mime_types):
        if mode != self.FileSelectionMode.FileSelectOpen:
            return []
        path, _ = QFileDialog.getOpenFileName(
            self.parent(), "打开示教项目", documents(), "示教项目 (*.json)"
        )
        return [path] if path and Path(path).suffix.lower() == ".json" else []


class Desktop(QMainWindow):
    def __init__(self, profile):
        super().__init__()
        self.setAttribute(Qt.WidgetAttribute.WA_DeleteOnClose)
        self.setWindowTitle("NERO 示教器 V1.0  ·  离线演练")
        self.resize(1400, 840)
        self.view = QWebEngineView(self)
        self.view.setContextMenuPolicy(Qt.ContextMenuPolicy.NoContextMenu)
        self.setCentralWidget(self.view)
        self.page = LocalPage(profile, self.view)
        self.view.setPage(self.page)
        self.page.permissionRequested.connect(lambda permission: permission.deny())
        self.page.fileSystemAccessRequested.connect(lambda request: request.reject())
        self.page.newWindowRequested.connect(lambda request: None)
        self.page.settings().setAttribute(
            QWebEngineSettings.WebAttribute.LocalStorageEnabled, True
        )
        for attr in ("LocalContentCanAccessRemoteUrls", "LocalContentCanAccessFileUrls",
                     "JavascriptCanOpenWindows", "AllowRunningInsecureContent"):
            self.page.settings().setAttribute(getattr(QWebEngineSettings.WebAttribute, attr), False)
        profile.downloadRequested.connect(self.save_file)
        self.ready = self.checking = self.approved = False
        self.view.loadFinished.connect(self.loaded)
        self.view.load(ENTRY_URL)

    def loaded(self, success):
        self.ready = success
        if not success:
            QMessageBox.warning(self, "加载失败", "请检查 NERO_V1.0.html 是否完整，或直接用浏览器打开。")

    def save_file(self, request):
        """浏览器生成的 JSON 和 CSV 先由用户指定位置，禁止网页指定任意路径。"""
        name = Path(request.downloadFileName()).name
        ext = Path(name).suffix.lower()
        if request.url().scheme() not in ("blob", "data") or ext not in (".json", ".csv"):
            request.cancel()
            return
        desc = "示教项目" if ext == ".json" else "实验数据"
        dialog = QFileDialog(self, "导出" + desc, str(Path(documents()) / name), f"{desc} (*{ext})")
        dialog.setAcceptMode(QFileDialog.AcceptMode.AcceptSave)
        dialog.setDefaultSuffix(ext[1:])
        if not dialog.exec():
            request.cancel()
            return
        path = Path(dialog.selectedFiles()[0])
        if path.suffix.lower() != ext:
            QMessageBox.warning(self, "导出取消", "文件名应以 " + ext + " 结尾。")
            request.cancel()
            return
        request.setDownloadDirectory(str(path.parent))
        request.setDownloadFileName(path.name)
        request.stateChanged.connect(self.download_status)
        request.accept()

    def download_status(self, state):
        if state == QWebEngineDownloadRequest.DownloadState.DownloadInterrupted:
            QMessageBox.warning(self, "未能导出", self.sender().interruptReasonString())

    def closeEvent(self, event):
        # Qt 的脚本执行结果异步返回，确认期间拦截重复关闭请求。
        if self.approved or not self.ready:
            event.accept()
            return
        event.ignore()
        if not self.checking:
            self.checking = True
            self.page.runJavaScript(
                "typeof window.neroCanClose !== 'function' || window.neroCanClose() === true",
                0, self.close_result,
            )

    def close_result(self, accepted):
        self.checking = False
        if accepted is True:
            self.approved = True
            QTimer.singleShot(0, self.close)


def main():
    app = QApplication(sys.argv[:1])
    app.setOrganizationName("NERO-Lab")
    app.setApplicationName("NERO-V1-Offline")
    if not ENTRY.is_file():
        QMessageBox.critical(None, "文件缺失", f"请解压完整软件包，未找到\n{ENTRY}")
        return 1
    # 具名配置将离线草稿保存在当前用户目录，与常规浏览器相互独立。
    profile = QWebEngineProfile("NERO-Offline", app)
    guard = OfflineOnly(profile)
    profile.setUrlRequestInterceptor(guard)
    window = Desktop(profile)
    window.showMaximized()
    return app.exec()


if __name__ == "__main__":
    sys.exit(main())
