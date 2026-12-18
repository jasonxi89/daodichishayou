import React from 'react'
import { act, fireEvent, render, screen } from '@testing-library/react'
import * as taroMock from '@tarojs/taro'

// Keep the timed home interactions independent of the digest request.
// The real card is exercised by digest-card and personal-menu.
jest.mock('../../components/DigestCard', () => ({
  __esModule: true,
  default: ({ fallback }: { fallback: React.ReactNode }) => fallback,
}))

jest.mock('../../data/recipes', () => ({
  __esModule: true,
  getLocalRecipe: jest.fn().mockReturnValue(null),
  fetchRecipeFromAPI: jest.fn().mockResolvedValue(null),
  default: {},
}))

jest.mock('../../services/api', () => ({
  __esModule: true,
  fetchTrending: jest.fn().mockResolvedValue({ total: 0, items: [] }),
  fetchCategories: jest.fn().mockResolvedValue([]),
  generateFoodsByCategory: jest.fn().mockResolvedValue({ foods: [], category: '' }),
  bulkGenerateFoodsByCategory: jest.fn().mockResolvedValue({ results: {} }),
  fetchDigest: jest.fn().mockResolvedValue(null),
}))

const mockGetStorageSync = taroMock.getStorageSync as jest.Mock
const mockSetStorageSync = taroMock.setStorageSync as jest.Mock

function loadIndexPage() {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  return require('../../pages/index/index').default as React.ComponentType
}

describe('Index hybrid-theme layout', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    jest.useFakeTimers()
    mockGetStorageSync.mockImplementation((key: string) => {
      if (key === 'drawCountTotal') return 4
      return {}
    })
  })

  afterEach(() => {
    jest.useRealTimers()
  })

  it('renders the custom navigation, date line and approved hero copy', () => {
    const IndexPage = loadIndexPage()
    render(<IndexPage />)

    expect(screen.getByText('到底吃啥哟')).toHaveClass('custom-navigation__title')
    expect(screen.getByRole('button', { name: '最近吃过' })).toBeInTheDocument()
    expect(screen.getByText(/^(早饭|午饭|晚饭|点心|夜宵)吃啥$/)).toBeInTheDocument()
    expect(screen.getByLabelText('候选菜单，30 道可选')).toHaveTextContent('随便')
    expect(screen.getByText(/月.+ · .+时分/)).toBeInTheDocument()
    expect(screen.getByText('第 4 次帮你定夺')).toBeInTheDocument()
  })

  it('renders MenuGrid, Chinese CountStepper and the decree CTA', () => {
    const IndexPage = loadIndexPage()
    render(<IndexPage />)

    expect(screen.getByText('挑个口味')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '反馈' })).toBeInTheDocument()
    expect(screen.getByText('壹')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '为我定夺' })).toBeInTheDocument()
  })

  it('keeps the decree label on one line', () => {
    const IndexPage = loadIndexPage()
    render(<IndexPage />)

    expect(screen.getByRole('button', { name: '为我定夺' })).toHaveClass('decree-btn')
    expect(screen.getByText('为我定夺')).toHaveClass('decree-btn__label')
  })

  it('keeps controls outside the scrollable menu on short screens', () => {
    const IndexPage = loadIndexPage()
    render(<IndexPage />)

    const scroll = document.querySelector('.home-scroll')
    expect(scroll).toHaveAttribute('scroll-y')
    expect(scroll).toContainElement(screen.getByText('挑个口味'))
    expect(scroll).not.toContainElement(screen.getByRole('button', { name: '为我定夺' }))
  })

  it('increments the draw count once the ceremony completes', () => {
    const IndexPage = loadIndexPage()
    render(<IndexPage />)

    fireEvent.click(screen.getByRole('button', { name: '为我定夺' }))
    act(() => {
      jest.advanceTimersByTime(2500)
    })

    expect(mockSetStorageSync).toHaveBeenCalledWith('drawCountTotal', 5)
    expect(screen.getByText('第 5 次帮你定夺')).toBeInTheDocument()
  })
})
