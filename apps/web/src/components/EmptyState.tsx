import Box from '@cloudscape-design/components/box'

interface Props {
  icon: string
  title: string
  description: string
}

export default function EmptyState({ icon, title, description }: Props) {
  return (
    <div className="psp-empty-state">
      <div className="psp-empty-state-icon">{icon}</div>
      <Box variant="h3" className="psp-empty-state-title">{title}</Box>
      <Box variant="p" color="text-status-inactive" className="psp-empty-state-description">
        {description}
      </Box>
    </div>
  )
}
