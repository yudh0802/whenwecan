export default function Home() {
  return (
    <div className="wrap">
      <h1 className="title">다같이 가능한 시간</h1>
      <p className="meta">
        단톡방에서 모두 가능한 약속 시간을 빠르게 잡아주는 도구입니다.
      </p>
      <div className="card">
        <h2>사용 방법</h2>
        <ol style={{ paddingLeft: 18, lineHeight: 1.7, fontSize: 14 }}>
          <li>
            카카오 PlayMCP에서 <b>다같이 가능한 시간</b> MCP를 활성화하세요.
          </li>
          <li>
            AI 채팅창에 “다음 주 평일 저녁에 친구 5명 약속 잡아줘”처럼
            요청하세요.
          </li>
          <li>받은 폴 URL을 단톡방에 공유하세요.</li>
          <li>멤버들이 가능한 시간을 체크하면 끝.</li>
        </ol>
      </div>
      <p className="muted">
        문의 / 피드백: github.com/yudh0802/whenwecan (예정)
      </p>
    </div>
  );
}
