import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import EmptyState from '../components/EmptyState'

describe('EmptyState', () => {
  it('renders icon, title, and description', () => {
    render(<EmptyState icon="[=]" title="No items" description="Nothing to display here." />)
    expect(screen.getByText('[=]')).toBeInTheDocument()
    expect(screen.getByText('No items')).toBeInTheDocument()
    expect(screen.getByText('Nothing to display here.')).toBeInTheDocument()
  })

  it('applies psp-empty-state class', () => {
    const { container } = render(<EmptyState icon="X" title="T" description="D" />)
    expect(container.querySelector('.psp-empty-state')).not.toBeNull()
  })
})
