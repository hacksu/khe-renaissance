export const DEFAULT_TABLE_MINUTES = 10;
export const MINUTES_BETWEEN_TABLES = 2;

export type CapacityOutlook = {
	minutesLeft: number;
	workingJudges: number;
	visitsLeft: number;
	unseenTeams: number;
	short: boolean;
};

export function capacityOutlook(input: {
	endsAt: Date;
	now: Date;
	workingJudges: number;
	timePerTable: number | null;
	unseenTeams: number;
}): CapacityOutlook | null {
	const minutesLeft = (input.endsAt.getTime() - input.now.getTime()) / 60_000;
	if (minutesLeft <= 0) return null;
	const minutesPerVisit = (input.timePerTable ?? DEFAULT_TABLE_MINUTES) + MINUTES_BETWEEN_TABLES;
	const visitsLeft = Math.floor(input.workingJudges * minutesLeft / minutesPerVisit);
	return {
		minutesLeft: Math.floor(minutesLeft),
		workingJudges: input.workingJudges,
		visitsLeft,
		unseenTeams: input.unseenTeams,
		short: visitsLeft < input.unseenTeams
	};
}
