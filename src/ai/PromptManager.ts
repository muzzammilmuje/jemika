export type PromptCategory = 'system' | 'assistant' | 'summarization' | 'citation' | 'analysis' | 'translation' | 'custom';

export interface PromptTemplate {
    id: string;
    category: PromptCategory;
    name: string;
    template: string;
    variables: string[];
    version: number;
}

export class PromptManager {
    private templates: Map<string, PromptTemplate> = new Map();

    constructor() {
        this.initializeDefaultTemplates();
    }

    private initializeDefaultTemplates() {
        // We establish built-in prompt categories so future features share the same structure.
        // The templates themselves remain largely empty or basic for now.
        
        this.registerTemplate({
            id: 'default-system',
            category: 'system',
            name: 'Default System Prompt',
            template: 'You are a helpful, provider-agnostic AI assistant running within ZeeVault.',
            variables: [],
            version: 1
        });

        this.registerTemplate({
            id: 'default-summarization',
            category: 'summarization',
            name: 'Default Summarization',
            template: 'Summarize the following text:\n\n{{text}}',
            variables: ['text'],
            version: 1
        });
        
        this.registerTemplate({
            id: 'default-analysis',
            category: 'analysis',
            name: 'Default Analysis',
            template: 'Analyze the following content:\n\n{{content}}',
            variables: ['content'],
            version: 1
        });
        
        // Assistant, Citation, Translation, Custom categories are established
        // and can be populated in future sprints.
    }

    registerTemplate(template: PromptTemplate) {
        this.templates.set(template.id, template);
    }

    getTemplate(id: string): PromptTemplate | undefined {
        return this.templates.get(id);
    }

    getTemplatesByCategory(category: PromptCategory): PromptTemplate[] {
        return Array.from(this.templates.values()).filter(t => t.category === category);
    }

    render(id: string, variables: Record<string, string>): string {
        const template = this.templates.get(id);
        if (!template) {
            throw new Error(`Prompt template with id ${id} not found.`);
        }

        let rendered = template.template;
        for (const [key, value] of Object.entries(variables)) {
            rendered = rendered.replace(new RegExp(`{{${key}}}`, 'g'), value);
        }

        return rendered;
    }
}

export const promptManager = new PromptManager();
