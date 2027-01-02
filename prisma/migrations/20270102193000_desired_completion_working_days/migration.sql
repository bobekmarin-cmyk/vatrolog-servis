-- Zadani rok željenog završetka: 2 radna dana za postojeće i nove tvrtke.
-- Postojeći nalozi zadržavaju spremljeni dueAt; migracija ih ne dira.
ALTER TABLE "Company" ADD COLUMN "desiredCompletionWorkingDays" INTEGER NOT NULL DEFAULT 2;
