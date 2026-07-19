import { invoke } from '@tauri-apps/api/core';

export interface FileStream {
    /** The vault-relative path this stream targets. */
    readonly path: string;
    read(offset: number, size: number): Promise<ArrayBuffer>;
    getSize(): Promise<number>;
}

export class TauriFileStream implements FileStream {
    // Public readonly so TauriPDFTransport (and event emitters) can include
    // the source file path in EventBus events without storing it separately.
    public readonly path: string;

    constructor(path: string) {
        this.path = path;
    }

    /**
     * Read `size` bytes starting at `offset` via the Rust file_read_chunk
     * command.  Rust returns Vec<u8> which Tauri serialises as a JSON array
     * of numbers; we convert to ArrayBuffer for the caller.
     */
    public async read(offset: number, size: number): Promise<ArrayBuffer> {
        const bytes = await invoke<number[]>('vault.file_read_chunk', {
            path: this.path,
            offset,
            length: size,   // Rust param name is `length`
        });
        return new Uint8Array(bytes).buffer;
    }

    public async getSize(): Promise<number> {
        return await invoke<number>('vault.file_get_size', { path: this.path });
    }
}
