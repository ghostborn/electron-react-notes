import {
  useState,
  useEffect,
  useRef,
  forwardRef,
  useImperativeHandle,
} from "react";
// 仅导入核心组件，避开导出冲突
import { Editor, Toolbar } from "@wangeditor/editor-for-react";
// 必须引入样式
import "@wangeditor/editor/dist/css/style.css";

const RichEditor = forwardRef(({ defaultValue = "" }, ref) => {
  // 编辑器实例
  const editorInstance = useRef(null);
  // 编辑器内容
  const [editorContent, setEditorContent] = useState(defaultValue);

  // ========== 核心修复：使用全兼容的菜单 key ==========
  // 仅保留所有版本都支持的基础按钮，移除易冲突的 header/headers
  const toolbarConfig = {
    // 全兼容的基础菜单 key（无任何冲突）
    toolbarKeys: [
      "bold", // 粗体（全版本兼容）
      "italic", // 斜体（全版本兼容）
      "underline", // 下划线（全版本兼容）
      "|", // 分割线（全版本兼容）
      "bgColor", // 背景色（全版本兼容）
      "|", // 分割线
      "bulletedList", // 无序列表（全版本兼容）
      "numberedList", // 有序列表（全版本兼容）
      "|", // 分割线
      "justifyLeft", // 左对齐（全版本兼容）
      "justifyCenter", // 居中对齐（全版本兼容）
      "justifyRight", // 右对齐（全版本兼容）
      "|", // 分割线
      "|", // 分割线
      "undo", // 撤销（全版本兼容）
      "redo", // 重做（全版本兼容）
    ],
    // 禁用自动注册未兼容的菜单
    excludeKeys: [],
  };

  // ========== 编辑器核心配置（全兼容） ==========
  const editorConfig = {
    placeholder: "请输入笔记内容...",
    // 关闭菜单自动注册，避免冲突
    autoRegisterModules: false,
    // 图片上传（纯前端 Base64，全版本兼容）
    MENU_CONF: {
      uploadImage: {
        server: "", // 禁用服务器上传
        base64LimitSize: 2 * 1024 * 1024, // 2MB
        customUpload: (file, insertFn) => {
          const reader = new FileReader();
          reader.readAsDataURL(file);
          reader.onload = () => {
            insertFn(reader.result, file.name, file.name);
          };
        },
      },
    },
    // 内容变化回调
    onChange: (editor) => {
      if (editor) {
        setEditorContent(editor.getHtml());
      }
    },
  };

  // ========== 编辑器生命周期（全兼容） ==========
  const handleCreated = (editor) => {
    // 手动注册基础模块，避免自动注册冲突
    editorInstance.current = editor;
    // 初始化内容
    if (defaultValue) {
      editor.setHtml(defaultValue);
    }
  };

  const handleDestroyed = () => {
    editorInstance.current = null;
  };

  // ========== 暴露给父组件的方法（兼容原有逻辑） ==========
  useImperativeHandle(
    ref,
    () => ({
      setContent: (html) => {
        if (editorInstance.current) {
          editorInstance.current.setHtml(html || "");
          setEditorContent(html || "");
        }
      },
      getContent: () => {
        if (editorInstance.current) {
          return editorInstance.current.getHtml().trim() || "";
        }
        return "";
      },
      clearContent: () => {
        if (editorInstance.current) {
          editorInstance.current.setHtml("");
          setEditorContent("");
        }
      },
    }),
    [],
  );

  // ========== 渲染编辑器（样式加固） ==========
  return (
    <div
      style={{
        flex: 1,
        border: "1px solid #dcdcdc",
        borderRadius: "4px",
        overflow: "hidden",
        backgroundColor: "#fff",
        minHeight: "400px", // 确保容器高度
      }}
    >
      {/* 工具栏：基础样式确保显示 */}
      <Toolbar
        editor={editorInstance.current}
        defaultConfig={toolbarConfig}
        mode="default"
        style={{
          borderBottom: "1px solid #dcdcdc",
          padding: "0 10px",
          height: "50px",
          lineHeight: "50px",
          backgroundColor: "#f8f9fa",
          boxSizing: "border-box",
        }}
      />
      {/* 编辑器主体：确保可编辑 */}
      <Editor
        defaultConfig={editorConfig}
        value={editorContent}
        onCreated={handleCreated}
        onDestroyed={handleDestroyed}
        style={{
          height: "calc(100% - 50px)",
          overflow: "auto",
          padding: "10px",
          outline: "none",
          boxSizing: "border-box",
        }}
      />
    </div>
  );
});

export default RichEditor;
