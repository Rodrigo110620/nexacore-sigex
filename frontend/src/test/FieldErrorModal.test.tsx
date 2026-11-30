import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import FieldErrorModal from '../components/ui/FieldErrorModal'

describe('Ventana de error de un campo', () => {
  it('se anuncia como alerta, con el campo como título y el motivo como descripción', () => {
    render(<FieldErrorModal open fieldLabel="el Nombre" message="El nombre es obligatorio" onContinue={vi.fn()} onClose={vi.fn()} />)
    const alerta = screen.getByRole('alertdialog', { name: 'Error en el Nombre' })
    expect(alerta).toHaveAccessibleDescription('El nombre es obligatorio')
    expect(alerta).toHaveAttribute('aria-modal', 'true')
  })

  it('cerrada no muestra nada', () => {
    const { container } = render(<FieldErrorModal open={false} fieldLabel="el Nombre" message="x" onContinue={vi.fn()} onClose={vi.fn()} />)
    expect(container).toBeEmptyDOMElement()
  })
})
