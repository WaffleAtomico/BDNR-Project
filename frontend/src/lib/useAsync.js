import { useCallback, useEffect, useRef, useState } from 'react'

// Ejecuta una función async y expone {data, error, loading, reload}
export function useAsync(fn, deps = [], { enabled = true } = {}) {
  const [state, setState] = useState({ data: null, error: null, loading: enabled })
  const seq = useRef(0)
  const run = useCallback(() => {
    if (!enabled) return
    const id = ++seq.current
    setState((s) => ({ ...s, loading: true, error: null }))
    Promise.resolve()
      .then(fn)
      .then(
        (data) => id === seq.current && setState({ data, error: null, loading: false }),
        (error) => id === seq.current && setState({ data: null, error, loading: false }),
      )
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, ...deps])
  useEffect(() => {
    run()
  }, [run])
  return {
    ...state,
    reload: run,
    setData: (data) => setState((s) => ({ ...s, data: typeof data === 'function' ? data(s.data) : data })),
  }
}
