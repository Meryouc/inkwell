/*---------------------------------------------------------------------------------------------
 *  Inkwell — line-clinic French word lists.
 *
 *  French-language counterparts to the English detectors in lineClinic.ts.
 *  Used when a scene's detected/declared language is French.
 *
 *  These are common-knowledge craft lists drawn from French novel-writing
 *  reference works (Bertrand, Pamart) and the author's own observations. No
 *  copyrighted material reproduced.
 *--------------------------------------------------------------------------------------------*/

export const EMOTION_WORDS_FR = [
	'en colère', 'furieux', 'furieuse', 'enragé', 'enragée',
	'triste', 'mélancolique', 'attristé', 'attristée', 'désolé', 'désolée',
	'heureux', 'heureuse', 'ravi', 'ravie', 'enchanté', 'enchantée',
	'effrayé', 'effrayée', 'terrifié', 'terrifiée', 'apeuré', 'apeurée',
	'gêné', 'gênée', 'embarrassé', 'embarrassée',
	'surpris', 'surprise', 'stupéfait', 'stupéfaite', 'étonné', 'étonnée',
	'confus', 'confuse', 'perplexe',
	'inquiet', 'inquiète', 'anxieux', 'anxieuse',
	'jaloux', 'jalouse', 'envieux', 'envieuse',
	'dégoûté', 'dégoûtée', 'écœuré', 'écœurée',
	'soulagé', 'soulagée', 'reconnaissant', 'reconnaissante',
	'nerveux', 'nerveuse',
];

export const EMOTION_PHRASES_FR = [
	'avec colère', 'avec surprise', 'avec horreur', 'avec dégoût', 'avec soulagement',
	'avec peur', 'avec inquiétude', 'avec joie', 'avec tristesse',
	'd\'un air', 'd\'un ton',
];

export const STOCK_GESTURES_FR = [
	'haussa les épaules', 'leva les yeux au ciel', 'fronça les sourcils',
	'serra les poings', 'prit une grande inspiration', 'prit une profonde inspiration',
	'inspira profondément', 'expira lentement', 'baissa les yeux',
	'détourna le regard', 'soupira', 'pinça les lèvres', 'serra la mâchoire',
	'passa une main dans ses cheveux', 'se mordit la lèvre',
];

export const BAD_DIALOGUE_TAGS_FR = [
	'grogna', 'siffla', 'rugit', 'cracha', 'gronda', 'éructa', 'tonna',
	'glapit', 's\'exclama', 's\'écria', 'protesta',
];

// French filter words — equivalent to "saw / felt / heard" in English.
export const FILTER_WORDS_FR = [
	'vit', 'voyait', 'aperçut', 'remarqua', 'observa',
	'sentit', 'sentait', 'éprouva', 'éprouvait', 'ressentit', 'ressentait',
	'entendit', 'entendait',
	'pensa', 'songea', 'se dit', 'se demanda',
	'sembla', 'semblait', 'parut', 'paraissait',
	'regarda', 'fixa',
];

// Le Guin's "ticks" — qualifier overuse — translated set.
export const QUALIFIERS_FR = [
	'très', 'tout à fait', 'plutôt', 'assez', 'un peu', 'juste',
	'simplement', 'vraiment', 'réellement', 'finalement', 'soudain', 'soudainement',
];
