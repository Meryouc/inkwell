declare module '*.css';

declare module 'markdown-it' {
	class MarkdownIt {
		constructor(options?: Record<string, unknown>);
		renderer: {
			rules: Record<string, ((...args: any[]) => string) | undefined>;
		};
		render(text: string): string;
		renderInline(text: string): string;
	}
	export default MarkdownIt;
}

declare module 'nspell' {
	interface NSpell {
		correct(word: string): boolean;
		suggest(word: string): string[];
	}
	export default function nspell(dictionary: { aff: string; dic: string }): NSpell;
}
