import { ThreeDHeading } from '../modules/graphics3d/components/ThreeDNav'
import '../modules/graphics3d/components/threeD.css'

export function ThreeDScenesPage() {
  return (
    <section className="panel workbench" aria-labelledby="workbench-title">
      <ThreeDHeading workbench="scenes" />
    </section>
  )
}
