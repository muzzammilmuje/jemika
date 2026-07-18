export interface IEditorProvider {
    setContent(content: string): void;
    getContent(): string;
    onContentChanged(callback: (newContent: string) => void): void;
}
