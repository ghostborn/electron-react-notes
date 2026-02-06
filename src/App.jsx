import { useState, useRef, useCallback, useEffect } from "react";
import NoteList from "./components/NoteList";
import RichEditor from "./components/RichEditor";

function App() {
  const [currentNote, setCurrentNote] = useState(null);
  const [status, setStatus] = useState("");
  const [updateProgress, setUpdateProgress] = useState(0);
  const editorRef = useRef(null);

  // ========== 通用的空内容过滤函数 ==========
  const isEmptyContent = (html) => {
    if (!html) return true;
    // 步骤1：去除所有 HTML 标签，只保留文本
    const text = html
      // 移除所有 HTML 标签
      .replace(/<[^>]*>/g, "")
      // 移除所有空白字符（空格、换行、制表符等）
      .replace(/\s+/g, "")
      // 移除全角空格
      .replace(/　/g, "");

    // 步骤2：如果纯文本为空，则判定为无内容
    return text.length === 0;
  };

  // 刷新列表的触发器（通过状态变化触发重新加载）
  const [refreshTrigger, setRefreshTrigger] = useState(0);

  // ========== 通用的刷新笔记列表方法 ==========
  const refreshNotesList = useCallback(async () => {
    try {
      setStatus("刷新列表中...");
      const result = await window.electronAPI.getNotesList();
      if (result.success) {
        setStatus("列表已刷新");
      } else {
        setStatus(`刷新失败：${result.msg}`);
      }
      // 触发状态变化，让 NoteList 重新加载
      setRefreshTrigger((prev) => prev + 1);
    } catch (err) {
      setStatus(`刷新失败：${err.message}`);
    }
  }, []);

  // 加载笔记
  const handleNoteClick = useCallback(async (note) => {
    try {
      setStatus("加载笔记中...");
      const result = await window.electronAPI.readNote(note.path);
      if (result.success) {
        editorRef.current?.setContent(result.content);
        setCurrentNote(note);
        setStatus(`已加载笔记「${note.name}」（编辑模式）`);
      } else {
        setStatus(result.msg);
      }
    } catch (err) {
      setStatus(`加载失败：${err.message}`);
    }
  }, []);

  const handleNoteDelete = useCallback(async () => {
    editorRef.current?.clearContent();
    setCurrentNote(null);
    setStatus("笔记已删除");
    await refreshNotesList();
  }, [refreshNotesList]);

  const handleSaveNote = useCallback(async () => {
    try {
      const rawContent = editorRef.current?.getContent() || "";
      console.log(rawContent, "rawContent");
      // 过滤空标签，判断是否真的有内容
      if (isEmptyContent(rawContent)) {
        setStatus("错误:笔记内容不能为空！");
        return;
      }
      setStatus("保存中...");
      // 关键：编辑模式传 noteName，新建模式不传（让主进程生成新文件）
      const noteName = currentNote?.name || "";
      const result = await window.electronAPI.saveNote(
        rawContent,
        currentNote?.name,
      );
      setStatus(result.msg);
      // 保存成功后：刷新列表 + 更新当前笔记状态
      if (result.success) {
        // 1. 自动刷新笔记列表
        await refreshNotesList();

        // 区分新建/编辑模式的反馈
        if (!currentNote) {
          // 新建笔记
          editorRef.current?.clearContent(); // 清空输入框
          setStatus("新笔记保存成功，已清空输入框（可继续创建）");
        } else {
          // 编辑已有笔记
          setStatus(`笔记「${currentNote.name}」保存成功（仍处于编辑模式）`);
        }
      }
    } catch (err) {
      setStatus(`保存失败：${err.message}`);
    }
  }, [currentNote, refreshNotesList]);

  // 切换到新建笔记模式
  const switchToNewNote = useCallback(() => {
    editorRef.current?.clearContent(); // 清空输入框
    setCurrentNote(null); // 重置为新建模式
    setStatus("已切换到新建笔记模式，可输入新内容");
    // 聚焦编辑器，方便直接输入
    if (editorRef.current && editorRef.current.focus) {
      editorRef.current.focus();
    }
  }, []);

  // 监听更新进度
  useEffect(() => {
    window.electronAPI.onUpdateProgress((progress) => {
      setUpdateProgress(progress);
    });
    return () => {
      window.electronAPI.onUpdateProgress(null); // 清理监听
    };
  }, []);

  // 手动触发更新检测
  const handleCheckUpdate = useCallback(async () => {
    try {
      const result = await window.electronAPI.checkUpdateManually();
      console.log(result, "result");
      setUpdateProgress(0);
      alert(result?.msg);
    } catch (err) {
      console.error(err, "err");
    }
  }, []);

  return (
    <div
      style={{
        display: "flex",
        height: "100vh",
        overflow: "hidden",
        margin: 0,
        padding: 0,
        fontFamily: "Arial, sans-serif",
      }}
    >
      <header style={{ padding: "20px" }}>
        <h3>React笔记应用</h3>
        <button onClick={handleCheckUpdate} style={{ padding: "8px 16px" }}>
          检查更新25
        </button>
        {updateProgress > 0 && updateProgress < 100 && (
          <div style={{ color: "#1890ff", fontSize: "14px" }}>
            后台更新中：{updateProgress}%，请勿关闭应用
          </div>
        )}
        {updateProgress === 100 && (
          <div style={{ color: "#52c41a", fontSize: "14px" }}>
            下载完成，即将自动重启...
          </div>
        )}
      </header>
      <NoteList
        onNoteClick={handleNoteClick}
        onNoteDelete={handleNoteDelete}
        refreshTrigger={refreshTrigger}
      />
      <div
        style={{
          flex: 1,
          padding: "16px",
          display: "flex",
          flexDirection: "column",
          height: "100vh",
          boxSizing: "border-box",
        }}
      >
        <div style={{ marginBottom: "16px" }}>
          <button
            style={{
              padding: "8px 20px",
              marginRight: "12px",
              backgroundColor: "#2196f3",
              color: "#fff",
              border: "none",
              borderRadius: "4px",
              cursor: "pointer",
              fontSize: "14px",
              transition: "background-color 0.2s",
            }}
            onClick={handleSaveNote}
            onMouseEnter={(e) => {
              e.currentTarget.style.backgroundColor = "#1976d2";
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.backgroundColor = "#2196f3";
            }}
          >
            {currentNote ? "保存修改" : "保存新笔记"}
          </button>
          <button
            style={{
              padding: "8px 20px",
              backgroundColor: "#4caf50",
              color: "#fff",
              border: "none",
              borderRadius: "4px",
              cursor: "pointer",
              fontSize: "14px",
              transition: "background-color 0.2s",
            }}
            onClick={switchToNewNote}
            onMouseEnter={(e) => {
              e.currentTarget.style.backgroundColor = "#388e3c";
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.backgroundColor = "#4caf50";
            }}
          >
            新建笔记
          </button>
        </div>

        {/* 显示当前模式（新建/编辑），提升用户体验 */}
        <div
          style={{
            marginBottom: "8px",
            fontSize: "12px",
            color: "#607d8b",
            fontWeight: 500,
          }}
        >
          当前模式：
          {currentNote ? `编辑笔记「${currentNote.name}」` : "新建笔记"}
        </div>
        <RichEditor ref={editorRef} />
        <div
          style={{
            marginTop: "12px",
            fontSize: "12px",
            color: "#666",
          }}
        >
          {status}
        </div>
      </div>
    </div>
  );
}

export default App;
