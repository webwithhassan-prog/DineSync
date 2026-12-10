import { PageHeading } from '../components/Ui';
import LoyaltyPanel from './LoyaltyPanel';

export default function RewardsView() {
  return <div className="ds-page">
    <PageHeading eyebrow="A REASON TO RETURN" title="Guest rewards" description="Check a guest's card and record the reward your team provides."/>
    <LoyaltyPanel/>
  </div>;
}
