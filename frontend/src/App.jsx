import { useEffect, useMemo, useRef, useState } from 'react'
import api from './api'

function App() {
  const [goals, setGoals] = useState([])
  const [goalsLoading, setGoalsLoading] = useState(true)
  const [goalsError, setGoalsError] = useState(null)

  const [stats, setStats] = useState(null)
  const [statsLoading, setStatsLoading] = useState(true)
  const [statsError, setStatsError] = useState(null)
  const [statsNeedsAuthToken, setStatsNeedsAuthToken] = useState(false)

  const [selectedGoalId, setSelectedGoalId] = useState(null)
  const [goalDetails, setGoalDetails] = useState(null)
  const [goalLoading, setGoalLoading] = useState(false)
  const [goalError, setGoalError] = useState(null)

  const [noteText, setNoteText] = useState('')
  const [noteLoading, setNoteLoading] = useState(false)
  const [noteError, setNoteError] = useState(null)

  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const savedTimerRef = useRef(null)

  useEffect(() => {
    // При загрузке страницы: загружаем цели и статистику.
    void loadGoals()
    void loadStats()

    return () => {
      if (savedTimerRef.current) clearTimeout(savedTimerRef.current)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  async function loadGoals() {
    setGoalsLoading(true)
    setGoalsError(null)
    try {
      const res = await api.get('/api/v1/goals')
      const list = Array.isArray(res.data) ? res.data : []
      setGoals(list)
    } catch (e) {
      setGoalsError(getErrorMessage(e))
    } finally {
      setGoalsLoading(false)
    }
  }

  async function loadStats() {
    setStatsLoading(true)
    setStatsError(null)
    setStatsNeedsAuthToken(false)

    try {
      const res = await api.get('/stats/summary')
      setStats(res.data)
    } catch (e) {
      const status = e?.response?.status
      if (status === 401) {
        setStatsNeedsAuthToken(true)
      } else {
        setStatsError(getErrorMessage(e))
      }
    } finally {
      setStatsLoading(false)
    }
  }

  async function selectGoal(goalId) {
    setSelectedGoalId(goalId)
    setGoalDetails(null)
    setGoalError(null)
    setGoalLoading(true)

    setNoteText('')
    setNoteError(null)
    setNoteLoading(true)

    try {
      const [goalRes, noteRes] = await Promise.all([
        api.get(`/api/v1/goals/${encodeURIComponent(goalId)}`),
        api.get(`/notes/goal/${encodeURIComponent(goalId)}`),
      ])

      setGoalDetails(goalRes.data)
      setNoteText(noteRes.data?.note ?? '')
    } catch (e) {
      setGoalError(getErrorMessage(e))
      setNoteError(getErrorMessage(e))
    } finally {
      setGoalLoading(false)
      setNoteLoading(false)
    }
  }

  async function saveNote() {
    if (!selectedGoalId) return

    setSaving(true)
    setNoteError(null)

    try {
      await api.post(`/notes/goal/${encodeURIComponent(selectedGoalId)}`, {
        note: noteText,
      })

      setSaved(true)
      if (savedTimerRef.current) clearTimeout(savedTimerRef.current)
      savedTimerRef.current = setTimeout(() => setSaved(false), 1500)
    } catch (e) {
      setNoteError(getErrorMessage(e))
    } finally {
      setSaving(false)
    }
  }

  const viewsByDayEntries = useMemo(() => {
    const obj = stats?.views_by_day
    if (!obj || typeof obj !== 'object') return []
    return Object.entries(obj).sort(([a], [b]) => a.localeCompare(b))
  }, [stats])

  return (
    <div
      style={{
        display: 'flex',
        gap: 16,
        padding: 16,
        fontFamily: 'system-ui, sans-serif',
        color: '#111',
        background: '#fff',
      }}
    >
      <div style={{ width: 320 }}>
        <h2>Goals</h2>
        {goalsLoading && <div>Loading goals...</div>}
        {goalsError && <div style={{ color: 'crimson' }}>Error: {goalsError}</div>}

        {!goalsLoading && !goalsError && (
          <ul style={{ paddingLeft: 16 }}>
            {goals.map((g) => {
              const id = g?.id ?? g?._id ?? g?.goal_id
              const label = g?.title ?? g?.name ?? g?.label ?? ''
              if (!id) return null

              const active = String(id) === String(selectedGoalId)

              return (
                <li key={String(id)} style={{ marginBottom: 6 }}>
                  <button
                    type="button"
                    onClick={() => selectGoal(id)}
                    style={{
                      width: '100%',
                      textAlign: 'left',
                      padding: '6px 8px',
                      border: '1px solid #ddd',
                      background: active ? '#f3f3f3' : '#fff',
                      color: '#111',
                      cursor: 'pointer',
                    }}
                  >
                    <div>
                      <b>{String(id)}</b>
                    </div>
                    {label && <div style={{ opacity: 0.8 }}>{String(label)}</div>}
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </div>

      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: 'flex', gap: 16, alignItems: 'flex-start' }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <h2>Goal details</h2>
            {!selectedGoalId && <div>Выбери цель слева.</div>}
            {selectedGoalId && goalLoading && <div>Loading goal...</div>}
            {selectedGoalId && goalError && <div style={{ color: 'crimson' }}>Error: {goalError}</div>}

            {selectedGoalId && !goalLoading && !goalError && goalDetails && (
              <pre
                style={{
                  whiteSpace: 'pre-wrap',
                  wordBreak: 'break-word',
                  padding: 12,
                  border: '1px solid #ddd',
                  borderRadius: 4,
                  background: '#fafafa',
                }}
              >
                {JSON.stringify(goalDetails, null, 2)}
              </pre>
            )}

            {selectedGoalId && (
              <div style={{ marginTop: 16 }}>
                <h3>Note</h3>
                {noteLoading && <div>Loading note...</div>}
                {noteError && <div style={{ color: 'crimson' }}>Error: {noteError}</div>}
                <textarea
                  value={noteText}
                  onChange={(e) => setNoteText(e.target.value)}
                  rows={6}
                  style={{
                    width: '100%',
                    padding: 8,
                    border: '1px solid #ddd',
                    borderRadius: 4,
                    color: '#111',
                    background: '#fff',
                  }}
                  placeholder="Твоя заметка..."
                />
                <div style={{ marginTop: 8, display: 'flex', gap: 12, alignItems: 'center' }}>
                  <button
                    type="button"
                    onClick={saveNote}
                    disabled={saving || !selectedGoalId}
                    style={{
                      padding: '6px 10px',
                      border: '1px solid #ccc',
                      borderRadius: 4,
                      background: '#eee',
                      color: '#111',
                      cursor: saving || !selectedGoalId ? 'not-allowed' : 'pointer',
                    }}
                  >
                    {saving ? 'Saving...' : 'Save note'}
                  </button>
                  {saved && <span>Saved</span>}
                </div>
              </div>
            )}
          </div>

          <div style={{ width: 300 }}>
            <h2>Stats</h2>
            {statsLoading && <div>Loading stats...</div>}
            {statsNeedsAuthToken && <div>Set auth_token in localStorage</div>}
            {statsError && <div style={{ color: 'crimson' }}>Error: {statsError}</div>}

            {!statsLoading && !statsNeedsAuthToken && !statsError && stats && (
              <div>
                <div>
                  <b>total_time_minutes:</b> {Number(stats.total_time_minutes) || 0}
                </div>
                <div style={{ marginTop: 10 }}>
                  <b>views_by_day:</b>
                  {viewsByDayEntries.length === 0 ? (
                    <div style={{ opacity: 0.8 }}>Нет данных</div>
                  ) : (
                    <ul style={{ paddingLeft: 16 }}>
                      {viewsByDayEntries.map(([date, count]) => (
                        <li key={date}>
                          {date}: {count}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

export default App

function getErrorMessage(error) {
  // Пытаемся аккуратно извлечь сообщение об ошибке из axios.
  const msg =
    error?.response?.data?.message ??
    error?.response?.data?.error ??
    error?.message ??
    String(error)
  return typeof msg === 'string' ? msg : String(msg)
}
