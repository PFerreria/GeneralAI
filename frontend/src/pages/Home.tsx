import { useNavigate } from 'react-router-dom'
import { Button, Title } from '../components/ui'

export default function Home() {
  const nav = useNavigate()
  return (
    <div className="pt-[6vh]">
      <Title>Check your model against your own rules.</Title>
      <p className="mb-10 max-w-[34ch] text-xl text-mist">
        <strong>G</strong>uideline-based <strong>A</strong>nalysis, <strong>V</strong>erification and <strong>E</strong>valuation of <strong>L</strong>LMs.
      </p>
      <Button onClick={() => nav('/connect')}>Start an audit →</Button>
    </div>
  )
}
