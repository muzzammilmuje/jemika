import { describe, it, expect } from 'vitest';
import { WikiLinkParser } from './WikiLinkParser';

describe('WikiLinkParser', () => {
    it('parses basic links', () => {
        const text = 'Hello [[World]]!';
        const links = WikiLinkParser.parse(text);
        expect(links.length).toBe(1);
        expect(links[0]).toMatchObject({
            target: 'World',
            isEmbed: false,
            alias: undefined,
            heading: undefined,
            block: undefined,
        });
    });

    it('parses aliases', () => {
        const text = '[[API|Documentation]]';
        const links = WikiLinkParser.parse(text);
        expect(links[0]).toMatchObject({
            target: 'API',
            alias: 'Documentation'
        });
    });

    it('parses headings', () => {
        const text = '[[Note#Section 1]]';
        const links = WikiLinkParser.parse(text);
        expect(links[0]).toMatchObject({
            target: 'Note',
            heading: 'Section 1'
        });
    });

    it('parses blocks', () => {
        const text = '[[Note^block123]]';
        const links = WikiLinkParser.parse(text);
        expect(links[0]).toMatchObject({
            target: 'Note',
            block: 'block123'
        });
    });

    it('parses heading and alias', () => {
        const text = '[[Note#Section 1|Click Here]]';
        const links = WikiLinkParser.parse(text);
        expect(links[0]).toMatchObject({
            target: 'Note',
            heading: 'Section 1',
            alias: 'Click Here'
        });
    });

    it('parses heading, block, and alias', () => {
        const text = '[[Note#Section^blockID|Alias Name]]';
        const links = WikiLinkParser.parse(text);
        expect(links[0]).toMatchObject({
            target: 'Note',
            heading: 'Section',
            block: 'blockID',
            alias: 'Alias Name'
        });
    });

    it('parses media embeds', () => {
        const text = '![[image.png]]';
        const links = WikiLinkParser.parse(text);
        expect(links[0]).toMatchObject({
            target: 'image.png',
            isEmbed: true
        });
    });

    it('parses duplicate paths', () => {
        const text = '[[Folder/Subfolder/Note]]';
        const links = WikiLinkParser.parse(text);
        expect(links[0]).toMatchObject({
            target: 'Folder/Subfolder/Note'
        });
    });

    it('parses unicode and emojis', () => {
        const text = '[[日本語#見出し^ブロック|エイリアス 😀]]';
        const links = WikiLinkParser.parse(text);
        expect(links[0]).toMatchObject({
            target: '日本語',
            heading: '見出し',
            block: 'ブロック',
            alias: 'エイリアス 😀'
        });
    });

    it('does not parse single brackets', () => {
        const text = '[This is a link](http://google.com)';
        const links = WikiLinkParser.parse(text);
        expect(links.length).toBe(0);
    });

    it('parses multiple links in same string', () => {
        const text = 'Here is [[Link 1]] and [[Link 2|Alias]]';
        const links = WikiLinkParser.parse(text);
        expect(links.length).toBe(2);
        expect(links[0].target).toBe('Link 1');
        expect(links[1].target).toBe('Link 2');
        expect(links[1].alias).toBe('Alias');
    });
});
