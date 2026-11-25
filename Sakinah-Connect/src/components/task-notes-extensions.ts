import { Extension, Node, mergeAttributes, InputRule, wrappingInputRule } from "@tiptap/core";

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    callout: {
      setCallout: () => ReturnType;
    };
    toggleBlock: {
      setToggleBlock: () => ReturnType;
    };
  }
}

/** Notion-style callout block. */
export const Callout = Node.create({
  name: "callout",
  group: "block",
  content: "block+",
  defining: true,
  parseHTML() {
    return [{ tag: 'div[data-type="callout"]' }];
  },
  renderHTML({ HTMLAttributes }) {
    return ["div", mergeAttributes(HTMLAttributes, { "data-type": "callout", class: "tn-callout" }), 0];
  },
  addCommands() {
    return {
      setCallout:
        () =>
        ({ commands }) =>
          commands.wrapIn(this.name),
    };
  },
});

export const ToggleSummary = Node.create({
  name: "toggleSummary",
  content: "paragraph+",
  defining: true,
  parseHTML() {
    return [{ tag: 'div[data-type="toggle-summary"]' }];
  },
  renderHTML({ HTMLAttributes }) {
    return [
      "div",
      mergeAttributes(HTMLAttributes, { "data-type": "toggle-summary", class: "tn-toggle-summary" }),
      0,
    ];
  },
});

export const ToggleContent = Node.create({
  name: "toggleContent",
  content: "block+",
  defining: true,
  parseHTML() {
    return [{ tag: 'div[data-type="toggle-content"]' }];
  },
  renderHTML({ HTMLAttributes }) {
    return [
      "div",
      mergeAttributes(HTMLAttributes, { "data-type": "toggle-content", class: "tn-toggle-content" }),
      0,
    ];
  },
});

/** Collapsible toggle block. */
export const ToggleBlock = Node.create({
  name: "toggleBlock",
  group: "block",
  content: "toggleSummary toggleContent",
  defining: true,
  addAttributes() {
    return {
      open: {
        default: true,
        parseHTML: (el) => (el as HTMLElement).getAttribute("data-open") !== "false",
        renderHTML: (attrs) => ({ "data-open": attrs.open ? "true" : "false" }),
      },
    };
  },
  parseHTML() {
    return [{ tag: 'div[data-type="toggle-block"]' }];
  },
  renderHTML({ HTMLAttributes }) {
    return [
      "div",
      mergeAttributes(HTMLAttributes, { "data-type": "toggle-block", class: "tn-toggle" }),
      0,
    ];
  },
  addCommands() {
    return {
      setToggleBlock:
        () =>
        ({ chain }) =>
          chain()
            .insertContent({
              type: this.name,
              attrs: { open: true },
              content: [
                { type: "toggleSummary", content: [{ type: "paragraph" }] },
                { type: "toggleContent", content: [{ type: "paragraph" }] },
              ],
            })
            .run(),
    };
  },
  addNodeView() {
    return ({ node, getPos, editor }) => {
      const dom = document.createElement("div");
      dom.className = "tn-toggle";
      dom.dataset.type = "toggle-block";
      dom.dataset.open = node.attrs.open ? "true" : "false";

      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "tn-toggle-chevron";
      btn.setAttribute("aria-label", "Toggle");
      btn.textContent = "▸";
      btn.addEventListener("mousedown", (e) => {
        e.preventDefault();
        const pos = typeof getPos === "function" ? getPos() : null;
        if (pos == null) return;
        const current = editor.state.doc.nodeAt(pos);
        if (!current) return;
        editor
          .chain()
          .command(({ tr }) => {
            tr.setNodeMarkup(pos, undefined, { ...current.attrs, open: !current.attrs.open });
            return true;
          })
          .run();
      });

      const content = document.createElement("div");
      content.className = "tn-toggle-body";
      dom.append(btn, content);

      return {
        dom,
        contentDOM: content,
        update: (updated) => {
          if (updated.type.name !== "toggleBlock") return false;
          dom.dataset.open = updated.attrs.open ? "true" : "false";
          return true;
        },
      };
    };
  },
});

/**
 * Extra markdown shortcuts that StarterKit does not cover the way we want:
 * - `" ` → quote
 * - `> ` → toggle (instead of blockquote)
 * - `[] ` → to-do list
 */
export const NotesInputShortcuts = Extension.create({
  name: "notesInputShortcuts",
  addInputRules() {
    const rules: InputRule[] = [];
    const blockquote = this.editor.schema.nodes.blockquote;
    if (blockquote) {
      rules.push(
        wrappingInputRule({
          find: /^"\s$/,
          type: blockquote,
        }),
      );
    }
    rules.push(
      new InputRule({
        find: /^>\s$/,
        handler: ({ range, chain }) => {
          chain().deleteRange({ from: range.from, to: range.to }).setToggleBlock().run();
        },
      }),
    );
    rules.push(
      new InputRule({
        find: /^\[\]\s$/,
        handler: ({ range, chain }) => {
          chain().deleteRange({ from: range.from, to: range.to }).toggleTaskList().run();
        },
      }),
    );
    return rules;
  },
});
