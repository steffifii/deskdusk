import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { LiquidLogo } from '../brand/LiquidLogo'
import { supportsRefraction } from '../brand/liquidGlass'

describe('brand', () => {
  it('shows the static mark when WebGL is not available', () => {
    const { getByRole, container } = render(<LiquidLogo size={40} label="DeskDusk" />)
    expect(getByRole('img', { name: 'DeskDusk' })).toBeTruthy()
    expect(container.querySelector('svg path')).toBeTruthy()
    expect(container.querySelector('canvas')).toBeNull()
  })

  it('gives each static mark its own gradient id', () => {
    const { container } = render(
      <>
        <LiquidLogo size={40} />
        <LiquidLogo size={36} />
      </>,
    )
    const ids = [...container.querySelectorAll('linearGradient')].map((g) => g.id)
    expect(ids).toHaveLength(2)
    expect(new Set(ids).size).toBe(2)
  })

  it('keeps plain frosted glass (no SVG refraction) outside Chromium', () => {
    expect(supportsRefraction()).toBe(false)
  })
})
