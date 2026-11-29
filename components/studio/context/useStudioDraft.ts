// components/studio/context/useStudioDraft.ts — 表单草稿、校验错误与技能编辑
'use client'

import { useCallback, useEffect, useState, type MutableRefObject } from 'react'
import { makeEmptyForm, type AgentForm } from '../types'
import { clearStudioDraft, loadStudioDraft, saveStudioDraft, type StudioDraftResult } from '../draft'

export interface StudioDraftApi {
  form: AgentForm
  setForm: (f: AgentForm | ((prev: AgentForm) => AgentForm)) => void
  fieldErrors: Record<string, string>
  setFieldErrors: (e: Record<string, string>) => void
  clearFieldError: (key: string) => void
  publishing: boolean
  setPublishing: (publishing: boolean) => void
  error: string | null
  setError: (error: string | null) => void
  draftReady: boolean
  addSkill: () => void
  updateSkill: (i: number, field: string, value: string) => void
  removeSkill: (i: number) => void
  resetDraft: () => void
  /** 把「表单 + 本次发布结果」写回 sessionStorage。 */
  persistDraft: (result: StudioDraftResult) => void
}

export function useStudioDraft({
  resetPublish,
  resetKeys,
  resetListing,
  applyDraftResult,
}: {
  /** 由后续 hook 回填的复位回调（避免草稿 hook 反向依赖发布 / 上架）。 */
  resetPublish: MutableRefObject<() => void>
  resetKeys: MutableRefObject<() => void>
  resetListing: MutableRefObject<() => void>
  /** 由发布 hook 回填：恢复草稿时应用上次的发布结果。 */
  applyDraftResult: MutableRefObject<((result: StudioDraftResult) => void) | null>
}): StudioDraftApi {
  const [form, setForm] = useState<AgentForm>(makeEmptyForm())
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  /** 只清指定 key；值没变时返回原对象，避免无意义的全局重渲染。 */
  const clearFieldError = useCallback((key: string) => {
    setFieldErrors(prev => {
      if (!(key in prev)) return prev
      const next = { ...prev }
      delete next[key]
      return next
    })
  }, [])
  const [publishing, setPublishing] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // 草稿持久化（sessionStorage）：刷新可恢复，关闭标签页即清。详见 ../draft.ts。
  // 恢复放在 effect 里而不是 useState 初始值，避免服务端预渲染与客户端水合不一致。
  // 该 effect 注册在 sandbox 预填之前：sandbox 的 setForm(prev => …) 才能基于恢复后的表单合并。
  const [draftReady, setDraftReady] = useState(false)
  useEffect(() => {
    const draft = loadStudioDraft()
    if (draft) {
      setForm(draft.form)
      // 发布结果由 Provider 通过 ref 回填（发布 hook 在其后组合，effect 执行前已就绪）。
      applyDraftResult.current?.(draft.result)
    }
    setDraftReady(true)
  }, [])

  /** 恢复完成前不写，否则会用空表单覆盖掉已存的草稿。 */
  const persistDraft = useCallback((result: StudioDraftResult) => {
    saveStudioDraft(form, result)
  }, [form])

  /** 清空草稿：重新开始一个 Agent（表单 + 本次发布结果一起复位）。 */
  const resetDraft = useCallback(() => {
    clearStudioDraft()
    setForm(makeEmptyForm())
    setFieldErrors({})
    setError(null)
    resetKeys.current()
    resetPublish.current()
    resetListing.current()
  }, [resetPublish, resetKeys, resetListing])

  const addSkill = () => setForm(prev => ({ ...prev, skills: [...prev.skills, { name: '', description: '', endpoint: '' }] }))
  const updateSkill = (i: number, field: string, value: string) => {
    setForm(prev => {
      const skills = [...prev.skills]
      skills[i] = { ...skills[i], [field]: value }
      return { ...prev, skills }
    })
  }
  const removeSkill = (i: number) => setForm(prev => ({ ...prev, skills: prev.skills.filter((_, idx) => idx !== i) }))

  return {
    form, setForm, fieldErrors, setFieldErrors, clearFieldError,
    publishing, setPublishing, error, setError, draftReady,
    addSkill, updateSkill, removeSkill, resetDraft, persistDraft,
  }
}
