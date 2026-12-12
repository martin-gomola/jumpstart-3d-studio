import { createRoot } from "react-dom/client";
import { MCP_TOOL_GROUPS, MCP_TOOL_NAMES } from "../../shared/tool-catalog.js";

export function initAiConnectionTools() {
  const root = document.getElementById("ai-connection-tools");
  if (!root) return;
  createRoot(root).render(<ToolCatalog />);
}

function ToolCatalog() {
  return <section className="ai-tool-catalog" aria-labelledby="ai-tool-catalog-title">
    <details>
      <summary id="ai-tool-catalog-title">MCP tools <span>({MCP_TOOL_NAMES.length})</span></summary>
      <p className="ai-tool-catalog-note">Tools available to connected AI clients, grouped by task.</p>
      <div className="ai-tool-catalog-groups">
        {MCP_TOOL_GROUPS.map(group => <section key={group.title} aria-label={group.title}>
          <h3>{group.title}</h3>
          <ul>{group.tools.map(name => <li key={name}><code>{name}</code></li>)}</ul>
        </section>)}
      </div>
    </details>
  </section>;
}
