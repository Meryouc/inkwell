/*---------------------------------------------------------------------------------------------
 *  Inkwell icons — TypeScript port of Design C's icon set.
 *
 *  Minimalist line-icon set, 16x16 baseline, 1.5px stroke, currentColor.
 *--------------------------------------------------------------------------------------------*/

import * as React from 'react';

interface IconProps {
	size?: number;
	className?: string;
	style?: React.CSSProperties;
}

interface IconBaseProps extends IconProps {
	d?: string;
	fill?: string;
	stroke?: string;
	strokeWidth?: number;
	children?: React.ReactNode;
	viewBox?: string;
}

const Icon: React.FC<IconBaseProps> = ({
	d, size = 16, fill = 'none', stroke = 'currentColor', strokeWidth = 1.5,
	children, viewBox = '0 0 16 16', style, className,
}) => (
	<svg width={size} height={size} viewBox={viewBox}
		fill={fill} stroke={stroke} strokeWidth={strokeWidth}
		strokeLinecap="round" strokeLinejoin="round"
		style={style} className={className} aria-hidden="true">
		{d ? <path d={d} /> : children}
	</svg>
);

export const Nib: React.FC<IconProps> = ({ size = 16, ...p }) => (
	<Icon size={size} viewBox="0 0 24 24" strokeWidth={1.4} {...p}>
		<path d="M20 4 C 16 4, 8 8, 5 14 L 4 18 L 4.5 19.5 L 6 20 L 10 19 C 16 16, 20 8, 20 4 Z" />
		<path d="M5.5 16.5 L 9 13" />
		<circle cx="11.5" cy="11.5" r="0.8" fill="currentColor" stroke="none" />
	</Icon>
);

export const Search: React.FC<IconProps> = (p) => (
	<Icon {...p}><circle cx="7" cy="7" r="4.5" /><path d="M10.5 10.5 L 14 14" /></Icon>
);

export const Settings: React.FC<IconProps> = (p) => (
	<Icon {...p}>
		<circle cx="8" cy="8" r="1.8" />
		<path d="M8 1.5 V3 M8 13 V14.5 M1.5 8 H3 M13 8 H14.5 M3.4 3.4 L 4.5 4.5 M11.5 11.5 L 12.6 12.6 M3.4 12.6 L 4.5 11.5 M11.5 4.5 L 12.6 3.4" />
	</Icon>
);

interface CaretProps extends IconProps { dir?: 'down' | 'right'; }
export const Caret: React.FC<CaretProps> = ({ dir = 'down', ...p }) => (
	<Icon {...p} viewBox="0 0 10 10" strokeWidth={1.6}
		style={{ transform: dir === 'right' ? 'rotate(-90deg)' : 'none', ...(p.style || {}) }}>
		<path d="M2 4 L 5 7 L 8 4" />
	</Icon>
);

export const Grip: React.FC<IconProps> = (p) => (
	<Icon {...p} viewBox="0 0 8 16" strokeWidth={1.4}>
		<circle cx="2.5" cy="4" r="0.7" fill="currentColor" />
		<circle cx="5.5" cy="4" r="0.7" fill="currentColor" />
		<circle cx="2.5" cy="8" r="0.7" fill="currentColor" />
		<circle cx="5.5" cy="8" r="0.7" fill="currentColor" />
		<circle cx="2.5" cy="12" r="0.7" fill="currentColor" />
		<circle cx="5.5" cy="12" r="0.7" fill="currentColor" />
	</Icon>
);

export const More: React.FC<IconProps> = (p) => (
	<Icon {...p}>
		<circle cx="3.5" cy="8" r="0.9" fill="currentColor" stroke="none" />
		<circle cx="8" cy="8" r="0.9" fill="currentColor" stroke="none" />
		<circle cx="12.5" cy="8" r="0.9" fill="currentColor" stroke="none" />
	</Icon>
);

export const X: React.FC<IconProps> = (p) => (
	<Icon {...p}><path d="M4 4 L 12 12 M12 4 L 4 12" /></Icon>
);

export const Plus: React.FC<IconProps> = (p) => (
	<Icon {...p}><path d="M8 3.5 V 12.5 M 3.5 8 H 12.5" /></Icon>
);

export const Person: React.FC<IconProps> = (p) => (
	<Icon {...p}>
		<circle cx="8" cy="6" r="2.4" />
		<path d="M3.5 13.5 C 4.5 10.5, 11.5 10.5, 12.5 13.5" />
	</Icon>
);

export const Pin: React.FC<IconProps> = (p) => (
	<Icon {...p}>
		<path d="M8 1.5 C 5 1.5, 3.5 3.5, 3.5 6 C 3.5 9, 8 14.5, 8 14.5 C 8 14.5, 12.5 9, 12.5 6 C 12.5 3.5, 11 1.5, 8 1.5 Z" />
		<circle cx="8" cy="6" r="1.6" />
	</Icon>
);

export const Scroll: React.FC<IconProps> = (p) => (
	<Icon {...p}>
		<path d="M3.5 3 H 11 V 13 H 5 C 4.2 13, 3.5 12.3, 3.5 11.5 V 3 Z" />
		<path d="M11 3 C 11.8 3, 12.5 3.7, 12.5 4.5 V 11 H 11" />
		<path d="M5.5 6 H 9 M5.5 8.5 H 9" />
	</Icon>
);

export const Spark: React.FC<IconProps> = (p) => (
	<Icon {...p}><path d="M8 2 L 9 6 L 13 7 L 9 8 L 8 12 L 7 8 L 3 7 L 7 6 Z" /></Icon>
);

export const Book: React.FC<IconProps> = (p) => (
	<Icon {...p}>
		<path d="M2.5 3 H 13.5 V 13 H 4.5 C 3.4 13, 2.5 12.1, 2.5 11 V 3 Z" />
		<path d="M2.5 11 C 2.5 10.2, 3.2 9.5, 4 9.5 H 13.5" />
		<path d="M5 5.5 H 11" />
	</Icon>
);

export const Comments: React.FC<IconProps> = (p) => (
	<Icon {...p}><path d="M2.5 3.5 H 13.5 V 10 H 9 L 6 13 V 10 H 2.5 Z" /></Icon>
);

// ─── Mode icons ────────────────────────────────────────────────────
// Plan: three columns (the corkboard / grid metaphor). Write: the existing
// Nib already reads as "compose", but we want something a bit more iconic
// for the mode pill — a clean ruled-page glyph. Edit: an editor's pencil
// with a strike-through stroke (mark-up).

export const ModePlan: React.FC<IconProps> = (p) => (
	<Icon {...p}>
		<rect x="2" y="3" width="3.5" height="10" rx="0.6" />
		<rect x="6.25" y="3" width="3.5" height="10" rx="0.6" />
		<rect x="10.5" y="3" width="3.5" height="10" rx="0.6" />
	</Icon>
);

export const ModeWrite: React.FC<IconProps> = (p) => (
	<Icon {...p}>
		<path d="M3 13.5 H 13" />
		<path d="M4.5 11 L 4.5 4 L 11.5 4 L 11.5 11" />
		<path d="M6 6 H 10 M 6 8 H 10 M 6 10 H 8.5" />
	</Icon>
);

export const ModeEdit: React.FC<IconProps> = (p) => (
	<Icon {...p}>
		<path d="M3 13 L 4.2 10.4 L 11 3.5 L 12.5 5 L 5.6 11.8 L 3 13 Z" />
		<path d="M9.5 5 L 11 6.5" />
	</Icon>
);

// ─── Sidebar tab icons ─────────────────────────────────────────────
// Manuscript reuses the Book glyph (already imported elsewhere). The
// remaining three need explicit icons matching their conceptual job.

export const Globe: React.FC<IconProps> = (p) => (
	<Icon {...p}>
		<circle cx="8" cy="8" r="5.5" />
		<ellipse cx="8" cy="8" rx="2.5" ry="5.5" />
		<path d="M2.5 8 H 13.5" />
	</Icon>
);

export const Clip: React.FC<IconProps> = (p) => (
	<Icon {...p}>
		<path d="M11 4.5 L 5.5 10 C 4.5 11, 4.5 12.5, 5.5 13.5 C 6.5 14.5, 8 14.5, 9 13.5 L 13 9.5" />
		<path d="M11 4.5 C 12 3.5, 12 2, 11 1 C 10 0, 8.5 0, 7.5 1 L 3.5 5 C 1.5 7, 1.5 10, 3.5 12" />
	</Icon>
);

export const Bubble: React.FC<IconProps> = (p) => (
	<Icon {...p}>
		<path d="M2.5 4 C 2.5 3.2, 3.2 2.5, 4 2.5 H 12 C 12.8 2.5, 13.5 3.2, 13.5 4 V 9 C 13.5 9.8, 12.8 10.5, 12 10.5 H 7 L 4.5 13 V 10.5 H 4 C 3.2 10.5, 2.5 9.8, 2.5 9 Z" />
	</Icon>
);
