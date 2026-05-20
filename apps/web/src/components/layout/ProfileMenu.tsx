"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { type SVGProps, useEffect, useRef, useState } from "react";

type ProfileMenuProps = {
  avatarUrl?: string | null;
  displayName: string;
  onLogout: () => void;
};

type MenuIconName = "logout" | "settings" | "user";


function MenuIcon({ name, ...props }: SVGProps<SVGSVGElement> & { name: MenuIconName }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" {...props}>
      {name === "user" ? (
        <>
          <circle cx="12" cy="8" r="4" />
          <path d="M4 21c1.6-4 4.2-6 8-6s6.4 2 8 6" strokeLinecap="round" />
        </>
      ) : null}
      {name === "settings" ? (
        <>
          <circle cx="12" cy="12" r="3" />
          <path
            d="M19 12a7 7 0 0 0-.1-1l2-1.5-2-3.4-2.4 1a7 7 0 0 0-1.7-1L14.5 3h-5l-.3 3.1a7 7 0 0 0-1.7 1l-2.4-1-2 3.4 2 1.5A7 7 0 0 0 5 12c0 .3 0 .7.1 1l-2 1.5 2 3.4 2.4-1a7 7 0 0 0 1.7 1l.3 3.1h5l.3-3.1a7 7 0 0 0 1.7-1l2.4 1 2-3.4-2-1.5c.1-.3.1-.7.1-1Z"
            strokeLinejoin="round"
          />
        </>
      ) : null}
      {name === "logout" ? (
        <>
          <path d="M10 5H5v14h5" />
          <path d="M14 8l4 4-4 4M18 12H9" strokeLinecap="round" strokeLinejoin="round" />
        </>
      ) : null}
    </svg>
  );
}

export function ProfileMenu({ avatarUrl, displayName, onLogout }: ProfileMenuProps) {
  const pathname = usePathname();
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    const handlePointerDown = (event: PointerEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setIsOpen(false);
      }
    };

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen]);

  const menuItems = [
    { href: "/profile", icon: "user" as const, label: "Profile" },
    { href: "/account-settings", icon: "settings" as const, label: "Account settings" },
  ];

  return (
    <div ref={menuRef} className="relative">
      {/* Profile picture trigger */}
      <button
        type="button"
        aria-expanded={isOpen}
        aria-haspopup="menu"
        aria-label="Open profile menu"
        onClick={() => setIsOpen((value) => !value)}
        className="grid h-11 w-11 place-items-center overflow-hidden rounded-full bg-brand-primary text-white shadow-[0_6px_18px_rgba(181,90,42,0.28)] ring-1 ring-brand-primary/25 transition hover:opacity-90 focus:outline-none focus:ring-2 focus:ring-brand-primary/40 focus:ring-offset-2 focus:ring-offset-app-bg"
      >
        {avatarUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={avatarUrl} alt={displayName} className="h-full w-full object-cover" />
        ) : (
          <MenuIcon name="user" className="h-5 w-5" aria-hidden="true" />
        )}
      </button>

      {/* Dropdown — warm surface, diffused shadow */}
      {isOpen ? (
        <div
          role="menu"
          className="absolute right-0 top-full mt-2 w-64 overflow-hidden rounded-lg bg-surface py-2 text-main warm-shadow-lg ring-1 ring-main/[0.08]"
        >
          <div className="border-b border-main/[0.08] px-4 py-3">
            <p className="truncate text-sm font-semibold text-main">{displayName}</p>
            <p className="mt-1 text-xs text-sub">Signed in</p>
          </div>

          {menuItems.map((item) => {
            const isActive = pathname === item.href;

            return (
              <Link
                key={item.href}
                href={item.href}
                role="menuitem"
                onClick={() => setIsOpen(false)}
                className={`flex min-h-11 items-center gap-3 px-4 text-sm font-semibold transition ${
                  isActive
                    ? "bg-brand-primary/[0.08] text-brand-primary"
                    : "text-main hover:bg-app-bg hover:text-brand-primary"
                }`}
              >
                <MenuIcon name={item.icon} className="h-5 w-5 shrink-0" aria-hidden="true" />
                {item.label}
              </Link>
            );
          })}

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setIsOpen(false);
              onLogout();
            }}
            className="flex min-h-11 w-full items-center gap-3 px-4 text-left text-sm font-semibold text-sub transition hover:bg-app-bg hover:text-main"
          >
            <MenuIcon name="logout" className="h-5 w-5 shrink-0" aria-hidden="true" />
            Sign out
          </button>
        </div>
      ) : null}
    </div>
  );
}
