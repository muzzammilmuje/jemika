import { KeyBinding } from "@codemirror/view";
import { Transaction, StateCommand, EditorSelection } from "@codemirror/state";

// Helper to wrap selection with text
const wrapSelection = (wrapper: string): StateCommand => {
    return ({ state, dispatch }) => {
        const changes = state.changeByRange(range => {
            const isWrapped =
                state.doc.sliceString(range.from - wrapper.length, range.from) === wrapper &&
                state.doc.sliceString(range.to, range.to + wrapper.length) === wrapper;

            if (isWrapped) {
                // Unwrap
                return {
                    changes: [
                        { from: range.from - wrapper.length, to: range.from, insert: "" },
                        { from: range.to, to: range.to + wrapper.length, insert: "" }
                    ],
                    range: EditorSelection.range(range.from - wrapper.length, range.to - wrapper.length)
                };
            } else {
                // Wrap
                return {
                    changes: [
                        { from: range.from, insert: wrapper },
                        { from: range.to, insert: wrapper }
                    ],
                    range: EditorSelection.range(range.from + wrapper.length, range.to + wrapper.length)
                };
            }
        });

        dispatch(
            state.update(changes, {
                scrollIntoView: true,
                annotations: Transaction.userEvent.of("input")
            })
        );
        return true;
    };
};

const insertMarkdownLink: StateCommand = ({ state, dispatch }) => {
    const changes = state.changeByRange(range => {
        const selectedText = state.doc.sliceString(range.from, range.to);
        const insertText = `[${selectedText}](url)`;
        return {
            changes: { from: range.from, to: range.to, insert: insertText },
            range: EditorSelection.range(
                range.from + selectedText.length + 3,
                range.from + selectedText.length + 6
            ) // Select 'url'
        };
    });

    dispatch(
        state.update(changes, {
            scrollIntoView: true,
            annotations: Transaction.userEvent.of("input")
        })
    );
    return true;
};

// Toggle list prefix
const toggleList = (prefix: string): StateCommand => {
    return ({ state, dispatch }) => {
        const changes = state.changeByRange(range => {
            const line = state.doc.lineAt(range.from);
            const lineText = line.text;
            
            // Check if already has prefix
            const listRegex = /^(\s*)([-*+]|\d+\.)\s/;
            const match = lineText.match(listRegex);
            
            if (match) {
                // Remove prefix
                return {
                    changes: { from: line.from, to: line.from + match[0].length, insert: match[1] },
                    range: EditorSelection.range(
                        Math.max(line.from, range.from - match[0].length + match[1].length),
                        Math.max(line.from, range.to - match[0].length + match[1].length)
                    )
                };
            } else {
                // Add prefix
                const leadingSpace = lineText.match(/^\s*/)?.[0] || "";
                return {
                    changes: { from: line.from + leadingSpace.length, insert: prefix },
                    range: EditorSelection.range(range.from + prefix.length, range.to + prefix.length)
                };
            }
        });

        dispatch(
            state.update(changes, {
                scrollIntoView: true,
                annotations: Transaction.userEvent.of("input")
            })
        );
        return true;
    };
};

export const markdownShortcuts: KeyBinding[] = [
    { key: "Mod-b", run: wrapSelection("**") },
    { key: "Mod-i", run: wrapSelection("*") },
    { key: "Mod-k", run: insertMarkdownLink },
    { key: "Mod-Shift-8", run: toggleList("- ") }, // Bullet list
    { key: "Mod-Shift-7", run: toggleList("1. ") }, // Numbered list
];
