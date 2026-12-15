import React, { useState, useEffect } from 'react';
import Navbar from './components/Navbar';
import KioskMode from './components/KioskMode';
import QuestionInsights from './components/QuestionInsights';

// 운영자 화면은 주소 끝에 #/insights 를 붙여서 연다 (방문객 키오스크 화면에는 노출하지 않음)
function useHashRoute() {
  const [hash, setHash] = useState(() => window.location.hash);
  useEffect(() => {
    const onChange = () => setHash(window.location.hash);
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  return hash;
}

const DEFAULT_FIGURES = [
  {
    id: "kim-koo",
    name: "백범 김구",
    title: "대한민국 임시정부 주석 & 독립운동가",
    era: "근현대 (1876 ~ 1949)",
    ageCategory: "장년/노년",
    voiceProfile: { voiceName: "ko-KR-InJoonNeural", tone: "중저음의 단호하고 진정성 있는 톤", speechStyle: "격식 있고 애국심 넘치는 명료한 어조", pitch: "-15Hz", rate: "-5%", volume: "+0%" },
    portraitUrl: "/images/kim-koo.webp",
    defaultVideoUrl: "/videos/kim-koo_talking_avatar.mp4",
    mouthCenterRatioY: 0.43,
    mouthScaleRatio: 0.11,
    avatarBg: "#2c1810",
    themeColor: "#e0a96d",
    description: "오직 한없이 가지고 싶은 것은 높은 문화의 힘이다."
  },
  {
    id: "king-sejong",
    name: "세종대왕",
    title: "조선 제4대 국왕 (한글 창제)",
    era: "조선 전기 (1397 ~ 1450)",
    ageCategory: "중년/장년",
    voiceProfile: { voiceName: "ko-KR-HyunsuMultilingualNeural", tone: "묵직하고 중후한 위엄있는 카리스마 성군 톤", speechStyle: "백성을 사랑하는 인자함과 위엄이 공존하는 어제 하오체", pitch: "-15Hz", rate: "-10%", volume: "+0%" },
    portraitUrl: "/images/king-sejong.webp",
    defaultVideoUrl: "/videos/dynamic_video_king-sejong_1788846379016.mp4",
    mouthCenterRatioY: 0.28,
    mouthScaleRatio: 0.08,
    avatarBg: "#3b0000",
    themeColor: "#f3c623",
    description: "나랏말싸미 댯귁에 달라 문자와로 서로 사맛디 아니할쎄"
  },
  {
    id: "yi-sun-sin",
    name: "충무공 이순신",
    title: "삼도수군통제사 & 난중일기",
    era: "조선 중기 (1545 ~ 1598)",
    ageCategory: "중년/장년",
    voiceProfile: { voiceName: "ko-KR-HyunsuMultilingualNeural", tone: "단호하고 기개 넘치는 삼도수군통제사 장수의 무관 톤", speechStyle: "절제되고 결의에 찬 충무공 장수 어조", pitch: "-20Hz", rate: "-5%", volume: "+0%" },
    portraitUrl: "/images/yi-sun-sin.webp",
    defaultVideoUrl: "/videos/yi-sun-sin_doc-yi-01.mp4",
    mouthCenterRatioY: 0.31,
    mouthScaleRatio: 0.09,
    avatarBg: "#0d1b2a",
    themeColor: "#4ea8de",
    description: "신에게는 아직 12척의 배가 있사옵니다."
  },
  {
    id: "yu-gwan-sun",
    name: "유관순 열사",
    title: "3·1 운동 독립운동가",
    era: "근대 (1902 ~ 1920)",
    ageCategory: "청년",
    voiceProfile: { voiceName: "ko-KR-SunHiNeural", tone: "맑고 당찬 3·1 운동 독립열사 청년 음성", speechStyle: "외침에 찬 독립 의지의 명료한 어조", pitch: "+10Hz", rate: "+0%", volume: "+0%" },
    portraitUrl: "/images/yu-gwan-sun.webp",
    defaultVideoUrl: "/videos/yu-gwan-sun_doc-yu-01.mp4",
    mouthCenterRatioY: 0.36,
    mouthScaleRatio: 0.10,
    avatarBg: "#1f2421",
    themeColor: "#69b578",
    description: "내 손톱이 빠져나가고 귀와 코가 잘려도 대한독립 만세!"
  },
  {
    id: "shin-saimdang",
    name: "신사임당",
    title: "조선 시대 문인, 화가, 여류 시인",
    era: "조선 중기 (1504 ~ 1551)",
    ageCategory: "중년",
    voiceProfile: { voiceName: "ko-KR-SunHiNeural", tone: "단아하고 온화한 품격의 여류 화가 음성", speechStyle: "온화하고 학식 깊은 품격 있는 어조", pitch: "-5Hz", rate: "-6%", volume: "+0%" },
    portraitUrl: "/images/shin-saimdang.webp",
    defaultVideoUrl: "/videos/shin-saimdang_doc-shin-01.mp4",
    avatarBg: "#2b2d42",
    themeColor: "#d8b4e2",
    description: "자연을 담은 초충도와 지혜로운 어미의 마음"
  }
];

export default function App() {
  const [figures, setFigures] = useState(DEFAULT_FIGURES);
  const [loading, setLoading] = useState(false);
  const route = useHashRoute();

  useEffect(() => {
    const loadFigures = async () => {
      try {
        let res;
        try {
          res = await fetch('/api/figures');
        } catch (e) {
          const host = window.location.hostname || 'localhost';
          res = await fetch(`http://${host}:3001/api/figures`);
        }
        const data = await res.json();
        if (data.figures && data.figures.length > 0) {
          setFigures(data.figures);
        }
      } catch (err) {
        console.warn('Using default figures fallback:', err);
      }
    };
    loadFigures();
  }, []);

  if (loading) {
    return (
      <div style={{
        height: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        color: 'var(--text-main)',
        fontSize: '1.1rem'
      }}>
        History-Nexus AI 시스템 로딩 중...
      </div>
    );
  }

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      <Navbar />
      <main style={{ flex: 1 }}>
        {route.startsWith('#/insights') ? <QuestionInsights /> : <KioskMode figures={figures} />}
      </main>
      <footer style={{
        textAlign: 'center',
        padding: '6px 20px',
        fontSize: '0.74rem',
        color: 'var(--text-muted)',
        borderTop: '1px solid rgba(255, 255, 255, 0.05)'
      }}>
        History-Nexus AI 역사 인물 대화 시스템 • AI+X Nexus 체험존 개발 프로젝트 • Re:Frame(리프레임)
      </footer>
    </div>
  );
}
