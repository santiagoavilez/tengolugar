import { cx } from "class-variance-authority";
import { twMerge } from "tailwind-merge";

const cn = (...inputs: Parameters<typeof cx>) => twMerge(cx(inputs));

export { cn };

export * from "./badge";
export * from "./button";
export * from "./card";
export * from "./dialog";
export * from "./input";
export * from "./label";
export * from "./separator";
export * from "./skeleton";
export * from "./textarea";
export * from "./toast";
