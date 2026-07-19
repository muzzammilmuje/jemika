export class TemplateParser {
    static parse(templateContent: string, context: { title: string; filepath: string }): string {
        let content = templateContent;
        
        const now = new Date();
        const dateStr = now.toLocaleDateString();
        const timeStr = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

        content = content.replace(/{{title}}/g, context.title);
        content = content.replace(/{{date}}/g, dateStr);
        content = content.replace(/{{time}}/g, timeStr);
        content = content.replace(/{{filepath}}/g, context.filepath);

        return content;
    }
}
