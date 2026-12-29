import { InputError } from "./validate.js";

/**
 * The hours a team counts for one component of a kind that takes work, for the
 * Migration screen's estimate. Kept on the project, so everyone estimates alike.
 */
export interface MigrationHours {
	/** A block the agent ports and a person reviews. */
	agent: number;
	/** A block from the block collection, where only the styling is the project's. */
	standard: number;
}

export const DEFAULT_MIGRATION_HOURS: MigrationHours = { agent: 6, standard: 2 };

const hours = (v: unknown): number => {
	if (typeof v !== "number" || !Number.isFinite(v) || v < 0 || v > 1000)
		throw new InputError("Hours for a component are a number from 0 to 1000.");
	return Math.round(v * 10) / 10;
};

export function migrationHours(v: unknown): MigrationHours {
	const b = (v ?? {}) as Record<string, unknown>;
	return { agent: hours(b.agent), standard: hours(b.standard) };
}
