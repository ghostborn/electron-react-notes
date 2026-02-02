import { useState, useEffect, useCallback } from "react";

// 新增：接收 refreshTrigger props，触发列表刷新
const NoteList = ({ onNoteClick, onNoteDelete, refreshTrigger }) => {
  const [notes, setNotes] = useState([]);
  const [status, setStatus] = useState("");

  // 加载笔记列表
  const loadNotes = useCallback(async () => {
    try {
      setStatus("加载中...");
      const result = await window.electronAPI.getNotesList();
      if (result.success) {
        setNotes(result.list);
        setStatus(
          result.list.length === 0 ? "暂无笔记，点击保存创建新笔记" : "",
        );
      } else {
        setStatus(result.msg);
        setNotes([]);
      }
    } catch (err) {
      setStatus(`加载失败：${err.message}`);
      setNotes([]);
    }
  }, []);

  // 1. 组件挂载时加载列表
  // 2. refreshTrigger 变化时（保存/删除笔记）重新加载列表
  useEffect(() => {
    loadNotes();
  }, [loadNotes, refreshTrigger]);

  // 刷新列表
  const refreshList = useCallback(async () => {
    await loadNotes();
    setStatus("列表已刷新");
  }, [loadNotes]);

  // 删除笔记
  const handleDelete = useCallback(
    async (fullName, e) => {
      e.stopPropagation();
      try {
        const result = await window.electronAPI.deleteNote(fullName);
        setStatus(result.msg);
        if (result.success) {
          await loadNotes();
          onNoteDelete();
        }
      } catch (err) {
        setStatus(`删除失败：${err.message}`);
      }
    },
    [loadNotes, onNoteDelete],
  );

  return (
    <div
      style={{
        width: 280,
        backgroundColor: "#f8f9fa",
        borderRight: "1px solid #dcdcdc",
        padding: "16px",
        display: "flex",
        flexDirection: "column",
        // height: "100vh",
      }}
    >
      <h2
        style={{
          fontSize: "18px",
          fontWeight: 600,
          margin: 0,
          marginBottom: "16px",
          color: "#333",
        }}
      >
        我的笔记
      </h2>

      <div style={{ flex: 1, overflowY: "auto", marginBottom: "16px" }}>
        {notes.length === 0 ? (
          <div
            style={{
              textAlign: "center",
              color: "#999",
              padding: "20px 0",
            }}
          >
            {status || "暂无笔记"}
          </div>
        ) : (
          notes.map((note) => (
            <div
              key={note.fullName}
              style={{
                padding: "10px 12px",
                backgroundColor: "#fff",
                borderRadius: "4px",
                marginBottom: "8px",
                cursor: "pointer",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                border: "1px solid #e9ecef",
                transition: "all 0.2s",
              }}
              onClick={() => onNoteClick(note)}
              onMouseEnter={(e) => {
                e.currentTarget.style.borderColor = "#2196f3";
                e.currentTarget.style.boxShadow = "0 2px 4px rgba(0,0,0,0.05)";
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.borderColor = "#e9ecef";
                e.currentTarget.style.boxShadow = "none";
              }}
            >
              <span
                style={{
                  flex: 1,
                  whiteSpace: "nowrap",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  color: "#333",
                }}
                title={note.name}
              >
                {note.name}
              </span>
              <button
                style={{
                  border: "none",
                  backgroundColor: "transparent",
                  color: "#ff4444",
                  cursor: "pointer",
                  fontSize: "16px",
                  padding: "2px 6px",
                  borderRadius: "2px",
                  transition: "background-color 0.2s",
                }}
                onClick={(e) => handleDelete(note.fullName, e)}
                onMouseEnter={(e) => {
                  e.currentTarget.style.backgroundColor = "#ffebee";
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.backgroundColor = "transparent";
                }}
              >
                ×
              </button>
            </div>
          ))
        )}
      </div>

      <button
        style={{
          padding: "8px 16px",
          backgroundColor: "#2196f3",
          color: "#fff",
          border: "none",
          borderRadius: "4px",
          cursor: "pointer",
          fontSize: "14px",
          transition: "background-color 0.2s",
        }}
        onClick={refreshList}
        onMouseEnter={(e) => {
          e.currentTarget.style.backgroundColor = "#1976d2";
        }}
        onMouseLeave={(e) => {
          e.currentTarget.style.backgroundColor = "#2196f3";
        }}
      >
        刷新列表
      </button>

      {status && (
        <div
          style={{
            marginTop: "8px",
            fontSize: "12px",
            color: "#666",
            textAlign: "center",
          }}
        >
          {status}
        </div>
      )}
    </div>
  );
};

export default NoteList;
