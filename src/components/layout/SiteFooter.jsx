import React from "react";

/**
 * Shared site footer rendered at the bottom of auth, staff, and admin layouts.
 */
export default function SiteFooter({ variant = "default" }) {
  const isAuth = variant === "auth";

  return (
    <footer
      className={
        isAuth
          ? "w-full border-t border-[#E8E3DF]/80 py-4 px-4 text-center text-xs text-[#786F6B]"
          : "w-full border-t border-border/60 py-4 px-4 lg:px-8 text-xs text-muted-foreground bg-card/30"
      }
    >
      <div
        className={
          isAuth
            ? "max-w-md mx-auto flex flex-col sm:flex-row items-center justify-center gap-1.5"
            : "max-w-[1400px] flex flex-col sm:flex-row items-center justify-between gap-2"
        }
      >
        <span>Chief Red Bear Children&apos;s Lodge · Family Wellness Platform</span>
        <span className="font-medium">&copy; Powered by Tetroz</span>
      </div>
    </footer>
  );
}
