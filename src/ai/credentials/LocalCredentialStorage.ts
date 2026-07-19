import { CredentialStorage } from './CredentialStorage';

/**
 * Temporary implementation using LocalStorage.
 * 
 * TODO: In the future, this should be replaced with a robust secure storage 
 * solution such as Tauri Stronghold or native OS Keychain. The AIManager and
 * AI Providers will remain unchanged when that happens, as they depend on the 
 * CredentialStorage abstraction.
 */
export class LocalCredentialStorage implements CredentialStorage {
    private readonly prefix = 'zeevault_secure_cred_';

    // Basic obfuscation just to prevent casual reading of plain text keys in devtools.
    // This is NOT true encryption and is only used temporarily.
    private obfuscate(value: string): string {
        return btoa(encodeURIComponent(value));
    }

    private deobfuscate(value: string): string {
        try {
            return decodeURIComponent(atob(value));
        } catch {
            return value;
        }
    }

    async get(key: string): Promise<string | null> {
        const stored = localStorage.getItem(this.prefix + key);
        if (!stored) return null;
        return this.deobfuscate(stored);
    }

    async set(key: string, value: string): Promise<void> {
        localStorage.setItem(this.prefix + key, this.obfuscate(value));
    }

    async delete(key: string): Promise<void> {
        localStorage.removeItem(this.prefix + key);
    }
}

export const credentialStorage = new LocalCredentialStorage();
