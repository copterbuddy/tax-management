import { useTranslation } from 'react-i18next';
import {
  formatBangkokDateTime24h,
  getBuildInfo,
  normalizeBuildEnv,
  type AppEnvironment,
} from '@/shared/config/buildInfo';

export interface DeployBadgeProps {
  env?: AppEnvironment | string;
  deployedAt?: string | null;
}

export function DeployBadge({ env, deployedAt }: DeployBadgeProps) {
  const { t } = useTranslation();
  const defaults = getBuildInfo();

  const resolvedEnv = env !== undefined ? normalizeBuildEnv(env) : defaults.env;
  const resolvedTime =
    deployedAt !== undefined ? formatBangkokDateTime24h(deployedAt) : defaults.formattedTime;

  const title = resolvedTime
    ? t('common:deployBadgeTitle', { env: resolvedEnv, time: resolvedTime })
    : t('common:deployBadgeNoTime', { env: resolvedEnv });

  const envClass = `deploy-badge-${resolvedEnv.toLowerCase()}`;

  return (
    <span className={`deploy-badge ${envClass}`} title={title} aria-label={title}>
      <span className="deploy-badge-dot" aria-hidden="true" />
      <span className="deploy-badge-env">{resolvedEnv}</span>
      {resolvedTime && <span className="deploy-badge-time">· {resolvedTime}</span>}
    </span>
  );
}
