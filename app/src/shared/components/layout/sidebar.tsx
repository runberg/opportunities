"use client"

import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import { signOut } from "next-auth/react"
import { useState, useEffect } from "react"
import { createPortal } from "react-dom"
import {
  LayoutDashboard,
  FileText,
  ScrollText,
  Factory,
  CalendarDays,
  Package,
  Boxes,
  Users,
  Trash2,
  ClipboardList,
  Mail,
  LogOut,
  User,
  Plus,
} from "lucide-react"
import { cn } from "@/shared/lib/utils"
import { NewOpportunityModal } from "@/modules/opportunities/components/new-opportunity-modal"
import { OpportunityModal } from "@/modules/opportunities/components/opportunity-modal"

interface SidebarProps {
  readonly userName: string
  readonly userRole: string
  readonly opportunitiesAccess: string
  readonly adhocAccess: string
  readonly inventoryAccess: string
  readonly clientsAccess: string
  /** Admins only: emails that exhausted their automatic retries. */
  readonly failedEmailCount: number
}

export function Sidebar({ userName, userRole, opportunitiesAccess, adhocAccess, inventoryAccess, clientsAccess, failedEmailCount }: SidebarProps) {
  const pathname = usePathname()
  const router = useRouter()
  const isAdmin = userRole === "ADMIN"
  const canCreateOpportunity = isAdmin || opportunitiesAccess === "FULL"
  const showOpportunities = isAdmin || opportunitiesAccess !== "NONE"
  const showAdhoc = isAdmin || adhocAccess !== "NONE"
  const showInventory = isAdmin || inventoryAccess !== "NONE"
  const [newModalOpen, setNewModalOpen] = useState(false)
  const [justCreatedId, setJustCreatedId] = useState<string | null>(null)
  const [mounted, setMounted] = useState(false)
  useEffect(() => { setMounted(true) }, [])

  function isActive(href: string) {
    if (href === "/dashboard") return pathname === "/dashboard"
    return pathname === href || pathname.startsWith(href + "/")
  }

  const linkCls = (href: string) => cn(
    "flex items-center gap-3 px-3 py-2 rounded-lg text-sm transition-colors",
    isActive(href)
      ? "bg-blue-600/20 text-blue-400"
      : "text-gray-400 hover:bg-white/5 hover:text-blue-300"
  )

  const dashboardCls = cn(
    "flex items-center gap-3 px-3 py-2 rounded-lg text-sm transition-colors",
    isActive("/dashboard")
      ? "bg-blue-600/20 text-blue-400"
      : "text-blue-300/70 hover:bg-white/5 hover:text-blue-300"
  )

  return (
    <>
    <aside className="w-60 text-white flex flex-col h-full fixed top-0 left-0 bottom-0 bg-[#0a1220]">
      {/* Logo */}
      <div className="px-5 py-5 border-b border-[#1a2d40]">
        <span className="text-lg font-semibold tracking-tight text-blue-400">
          Opportunities<sup className="text-[10px] font-bold text-white ml-0.5 tracking-normal">AI</sup>
        </span>
      </div>

      {/* New Opportunity */}
      {canCreateOpportunity && (
        <div className="px-3 py-3 border-b border-[#1a2d40]">
          <button
            type="button"
            onClick={() => setNewModalOpen(true)}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 bg-[#006fff] hover:bg-blue-600 text-white text-sm font-medium rounded-lg transition-colors"
          >
            <Plus size={16} />
            New Opportunity
          </button>
        </div>
      )}

      {/* Navigation */}
      <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
        {(isAdmin || clientsAccess !== "NONE") && (
          <Link href="/clients" className={linkCls("/clients")}><Users size={18} /> Clients</Link>
        )}
        {showOpportunities && (
          <>
            <div className="pt-2 pb-1 px-3">
              <span className="text-xs font-semibold uppercase tracking-wider text-[#3d5570]">Opportunities</span>
            </div>
            <Link href="/dashboard" className={dashboardCls}>
              <LayoutDashboard size={18} />
              Dashboard
            </Link>
            <Link href="/opportunities" className={linkCls("/opportunities")}>
              <FileText size={18} />
              Quotes
            </Link>
            <Link href="/els" className={linkCls("/els")}>
              <ScrollText size={18} />
              ELs
            </Link>
            <Link href="/production" className={linkCls("/production")}>
              <Factory size={18} />
              Production
            </Link>
            <Link href="/deliveries" className={linkCls("/deliveries")}>
              <CalendarDays size={18} />
              Delivery
            </Link>
          </>
        )}

        {showAdhoc && (
          <>
            <div className="pt-4 pb-1 px-3">
              <span className="text-xs font-semibold uppercase tracking-wider text-[#3d5570]">Ad Hoc</span>
            </div>
            <Link href="/adhoc" className={linkCls("/adhoc")}>
              <Package size={18} />
              Ad Hoc Deliveries
            </Link>
          </>
        )}

        {showInventory && (
          <>
            <div className="pt-4 pb-1 px-3">
              <span className="text-xs font-semibold uppercase tracking-wider text-[#3d5570]">Inventory</span>
            </div>
            <Link href="/inventory" className={linkCls("/inventory")}>
              <Boxes size={18} />
              Inventory
            </Link>
          </>
        )}

        {isAdmin && (
          <>
            <div className="pt-4 pb-1 px-3">
              <span className="text-xs font-semibold uppercase tracking-wider text-[#3d5570]">Admin</span>
            </div>
            <Link href="/admin/products" className={linkCls("/admin/products")}>
              <Package size={18} />
              Products
            </Link>
            <Link href="/admin/users" className={linkCls("/admin/users")}>
              <Users size={18} />
              Users
            </Link>
            <Link href="/admin/smtp" className={linkCls("/admin/smtp")}>
              <Mail size={18} />
              Email / SMTP
              {failedEmailCount > 0 && (
                <span
                  className="ml-auto min-w-5 px-1.5 py-0.5 rounded-full bg-red-600 text-white text-[10px] font-semibold text-center leading-none"
                  title={`${failedEmailCount} email${failedEmailCount === 1 ? "" : "s"} failed to send`}
                >
                  {failedEmailCount}
                </span>
              )}
            </Link>
            <Link href="/admin/logs" className={linkCls("/admin/logs")}>
              <ClipboardList size={18} />
              System Log
            </Link>
            <Link href="/admin/opportunities" className={linkCls("/admin/opportunities")}>
              <Trash2 size={18} />
              Delete
            </Link>
          </>
        )}
      </nav>

      {/* User section */}
      <div className="px-3 py-4 border-t border-[#1a2d40] space-y-1">
        <Link href="/profile" className={linkCls("/profile")}>
          <User size={18} />
          <div className="min-w-0">
            <div className="text-xs truncate text-white">{userName}</div>
            <div className="text-xs capitalize text-[#3d5570]">{userRole.toLowerCase()}</div>
          </div>
        </Link>
        <button
          type="button"
          onClick={() => signOut({ callbackUrl: "/login" })}
          className="w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm text-gray-400 hover:bg-white/5 hover:text-blue-300 transition-colors"
        >
          <LogOut size={18} />
          Sign out
        </button>
      </div>
    </aside>

    {mounted && newModalOpen && createPortal(
      <NewOpportunityModal
        canLinkClient={isAdmin || clientsAccess === "FULL"}
        onClose={() => setNewModalOpen(false)}
        onCreated={(id) => {
          setNewModalOpen(false)
          setJustCreatedId(id)
          router.refresh()
        }}
      />,
      document.body
    )}

    {mounted && createPortal(
      <OpportunityModal
        opportunityId={justCreatedId}
        onClientNavigate={() => setJustCreatedId(null)}
        onClose={() => { setJustCreatedId(null); router.refresh() }}
        isAdmin={isAdmin}
        justCreated
      />,
      document.body
    )}
  </>
  )
}
