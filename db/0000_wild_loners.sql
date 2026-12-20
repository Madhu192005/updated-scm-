CREATE TABLE `entries` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`room` text NOT NULL,
	`entity` text NOT NULL,
	`version` integer NOT NULL,
	`op` text NOT NULL,
	`fingerprint` text NOT NULL,
	`who` text NOT NULL,
	`time` integer NOT NULL,
	`kind` text NOT NULL,
	`note` text NOT NULL,
	`delta` integer NOT NULL,
	`snapshot` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `version_once` ON `entries` (`room`,`entity`,`version`);--> statement-breakpoint
CREATE UNIQUE INDEX `operation_once` ON `entries` (`room`,`op`);--> statement-breakpoint
CREATE INDEX `timeline` ON `entries` (`room`,`id`);