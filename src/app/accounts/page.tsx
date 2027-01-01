"use client";

import Link from "next/link";
import { Coins, Wallet } from "lucide-react";
import { PageHeader } from "@/components/ui/PageHeader";
import { useModules } from "@/contexts/ModulesContext";

const LINKS = [
  { href: "/accounts/finance", icon: Coins, title: "Student Fees", text: "Bill students, record payments, print receipts and download reports." },
  { href: "/accounts/fees", icon: Wallet, title: "Fees", text: "Hostel and transport dues." },
];

export default function AccountsPage() {
  const { pathEnabled } = useModules();
  const links = LINKS.filter((link) => pathEnabled(link.href));
  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <PageHeader title="Accounts" subtitle="Everything to do with fees." />
      {links.length === 0 && <p className="text-sm text-gray-500">The fees pages are switched off on this site. Ask your admin.</p>}
      <div className="grid gap-4 sm:grid-cols-2">
        {links.map(({ href, icon: Icon, title, text }) => (
          <Link key={href} href={href} className="rounded-xl border border-gray-200 bg-white p-5 transition-colors hover:border-orange-300">
            <Icon size={20} className="text-orange-600" />
            <h2 className="mt-3 text-sm font-semibold text-gray-900">{title}</h2>
            <p className="mt-1 text-sm text-gray-500">{text}</p>
          </Link>
        ))}
      </div>
    </div>
  );
}
