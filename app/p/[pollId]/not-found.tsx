export default function PollNotFound() {
  return (
    <div className="wrap">
      <h1 className="title">폴을 찾을 수 없습니다</h1>
      <p className="meta">
        링크가 잘못되었거나, 폴이 만료(30일)되었습니다. 폴을 만든 사람에게
        새 링크를 요청해 주세요.
      </p>
    </div>
  );
}
