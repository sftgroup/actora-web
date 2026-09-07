// app/user/plans/page.tsx — Subscription plan management for agent creators
// Entry point for the (previously unmounted) SubscriptionManager, so users can
// create new on-chain subscription plans from the web UI.
'use client'

import { AppLayout } from '@/components/layout/AppLayout'
import { useTranslation } from 'react-i18next'
import { SubscriptionManager } from '@/components/agent/dashboard/SubscriptionManager'
import { CreditCard } from 'lucide-react'

export default function PlansPage() {
  const { t } = useTranslation()
  return (
    <AppLayout>
      <div className="max-w-5xl mx-auto py-8 px-6 space-y-6">
        <div>
          <h1 className="heading-md flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-accent-purple/10 flex items-center justify-center"><CreditCard className="w-5 h-5 text-accent-purple" /></div>
            {t('userPlans.title')}
          </h1>
          <p className="body text-text-secondary mt-1">{t('userPlans.subtitle')}</p>
        </div>
        <SubscriptionManager />
      </div>
    </AppLayout>
  )
}
