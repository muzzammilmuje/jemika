import { ChatMessage } from './providers/AIProvider';

export interface ConversationSession {
    id: string;
    title: string;
    messages: ChatMessage[];
    metadata: Record<string, any>;
    createdAt: number;
    updatedAt: number;
}

export class ConversationManager {
    private sessions: Map<string, ConversationSession> = new Map();

    createSession(id: string, title: string = 'New Conversation', metadata: Record<string, any> = {}): ConversationSession {
        const session: ConversationSession = {
            id,
            title,
            messages: [],
            metadata,
            createdAt: Date.now(),
            updatedAt: Date.now()
        };
        this.sessions.set(id, session);
        return session;
    }

    getSession(id: string): ConversationSession | undefined {
        return this.sessions.get(id);
    }

    deleteSession(id: string): void {
        this.sessions.delete(id);
    }

    addMessage(sessionId: string, message: ChatMessage): void {
        const session = this.sessions.get(sessionId);
        if (session) {
            session.messages.push(message);
            session.updatedAt = Date.now();
        } else {
            throw new Error(`Session ${sessionId} not found`);
        }
    }

    getMessages(sessionId: string): ChatMessage[] {
        const session = this.sessions.get(sessionId);
        return session ? [...session.messages] : [];
    }
    
    updateSessionMetadata(sessionId: string, metadata: Record<string, any>): void {
        const session = this.sessions.get(sessionId);
        if (session) {
            session.metadata = { ...session.metadata, ...metadata };
            session.updatedAt = Date.now();
        }
    }
    
    // Future enhancements: token estimation for context window management,
    // streaming state per session, etc.
}

export const conversationManager = new ConversationManager();
