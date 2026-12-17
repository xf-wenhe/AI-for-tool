"""Local preview and patch viewer. Never starts a review."""
from html import escape
from studio_theme import Qt, label, btn
from PySide6.QtGui import QFontDatabase, QColor, QSyntaxHighlighter, QTextOption
from PySide6.QtWidgets import QDialog, QVBoxLayout, QHBoxLayout, QPlainTextEdit, QTextBrowser, QStackedWidget
from readable_text import ReadingPane


class DiffColors(QSyntaxHighlighter):
    def highlightBlock(self, text):
        if text.startswith(('--- ', '+++ ', 'diff --git ', 'index ')):
            tone = '#536d88'
        elif text.startswith('@@'):
            tone = '#285bad'
        elif text.startswith('+'):
            tone = '#087050'
        elif text.startswith('-'):
            tone = '#b73736'
        else:
            return
        self.setFormat(0, len(text), QColor(tone))


def show_patch(parent, path, title, patch):
    from diff_editor import DiffDialog
    dialog = DiffDialog(parent, path, title, patch)
    dialog.show()
    return dialog


class PreviewView(QStackedWidget):
    """Links are limited to the local summary; never parse the model payload as HTML."""
    def __init__(self, parent):
        super().__init__()
        self.summary = QTextBrowser()
        self.summary.setAccessibleName('审查提示与待发送文件')
        self.summary.setOpenLinks(False)
        self.summary.setOpenExternalLinks(False)
        self.summary.setUndoRedoEnabled(False)
        self.summary.setWordWrapMode(QTextOption.WrapAtWordBoundaryOrAnywhere)
        self.summary.setStyleSheet('QTextBrowser{border:0;background:white;color:#22384b;padding:10px 16px;}')
        self.anchorClicked = self.summary.anchorClicked
        self.anchorClicked.connect(parent.preview_diff)
        self.addWidget(self.summary)
        self.raw = ReadingPane('发送原文')
        self.addWidget(self.raw)

    def toPlainText(self):
        return self.currentWidget().toPlainText()

    def clear(self):
        self.raw.clear()
        self.summary.clear()
        self.setCurrentWidget(self.summary)

    def setPlainText(self, text):
        self.clear()
        self.summary.setPlainText(text)

    def show_batch(self, plan, api, idx, raw):
        import review_policy
        if raw:
            self.setCurrentWidget(self.raw)
            self.raw.setPlainText(review_policy.message(plan, api, idx))
            return
        self.setCurrentWidget(self.summary)
        self.raw.clear()
        batch = plan['batches'][idx]
        policy = review_policy.profile(plan, api, idx)
        count = len(plan.get('selected_excluded', ())) + len(plan.get('skip', {}))
        prior = sum(len(p.get('prior', ())) for p in batch)
        notes = ['随附所选差异及适用规则']
        if prior:
            notes.append(f'复核 {prior} 条相关旧意见')
        if count:
            notes.append(f'另有 {count} 个勾选文件未发送，详见变更清单')
        parts = [
            f'<p style="font-size:16px;color:#152e44;margin:2px 0 6px"><b>只审查本批 {len(batch)} 个文件的改动</b></p>',
            '<p style="font-size:14px;margin:0 0 6px">按工程与全局审查规范核对回归、性能和安全风险，给出位置、证据和最小修复建议。</p>',
            '<p style="font-size:12px;color:#475d70;margin:0 0 12px">'
            f'<b>审查方式</b>　{escape(policy.title)}<br>本机 OCR 仅取范围与规则，不执行整仓 /review。</p>',
            '<table width="100%" cellspacing="0" cellpadding="8">',
        ]
        parts.extend(self._row(i, p) for i, p in enumerate(batch))
        parts.append('</table><p style="font-size:12px;color:#526579;margin-top:10px">'+
                     '　 · 　'.join(notes)+'</p>')
        self.summary.setHtml(''.join(parts))

    @staticmethod
    def _row(i, item):
        status = str(item.get('status','')).lower()
        label, color = {
            'added': ('新增','#067254'), 'untracked': ('新增','#067254'),
            'deleted': ('删除','#b23839'), 'renamed': ('更名','#7051ac'),
        }.get(status, ('修改','#285b93'))
        path = escape(item['path']).replace(' ', '&nbsp;')
        cut = max(path.rfind('/'), path.rfind(chr(92))) + 1
        path = f'<span style="color:#365b82">{path[:cut]}</span><b>{path[cut:]}</b>'
        lines = item['patch'].splitlines()
        added = sum(s.startswith('+') and not s.startswith('+++ ') for s in lines)
        removed = sum(s.startswith('-') and not s.startswith('--- ') for s in lines)
        bg = '#f1f7f8' if not i % 2 else '#f8fafc'
        link = f'href="review-diff:{i}" style="text-decoration:none;color:#00685d"'
        return (f'<tr bgcolor="{bg}"><td width="50" style="color:{color}"><b>{label}</b></td>'
                f'<td><a {link}>{path}</a></td>'
                f'<td width="110" align="right"><span style="color:#157051">+{added}</span>　'
                f'<span style="color:#b23839">−{removed}</span></td>'
                f'<td width="88" align="right"><a {link}>查看差异 ›</a></td></tr>')
