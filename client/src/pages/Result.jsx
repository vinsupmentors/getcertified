import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import api from '../lib/api';
import { IconArrowLeft, IconArrowRight, IconCheck, IconCross } from '../components/Icon';

export default function Result() {
  const { subjectId } = useParams();
  const [result, setResult] = useState(null);
  const [showReview, setShowReview] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    api.get(`/student/result/${subjectId}`).then(({ data }) => setResult(data))
      .catch(err => setError(err.response?.data?.error || 'No result found.'));
  }, [subjectId]);

  if (error) return <div className="min-h-screen flex items-center justify-center text-center text-red-600 p-10">{error}</div>;
  if (!result) return <div className="min-h-screen flex items-center justify-center text-gray-400">Loading…</div>;

  const pass = result.status === 'passed';
  const answered = result.evaluation.filter(e => e.yourAnswer).length;

  return (
    <div className="min-h-screen w-full">
      <div className="flex items-center justify-between px-10 py-4 bg-white border-b border-gray-200">
        <div className="flex items-center gap-2.5">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none"><rect x="2" y="3" width="20" height="14" rx="2" stroke="#4F46E5" strokeWidth="1.8"/><path d="M8 21h8M12 17v4" stroke="#4F46E5" strokeWidth="1.8" strokeLinecap="round"/></svg>
          <span className="font-bold text-lg text-gray-900">GetCertified</span>
        </div>
        <Link to="/dashboard" className="flex items-center gap-1.5 text-sm text-indigo-600 font-semibold"><IconArrowLeft className="w-4 h-4" /> Back to Dashboard</Link>
      </div>

      <div className="max-w-4xl mx-auto px-6 py-11">
        <div className="bg-white border border-gray-200 rounded-2xl p-9 flex flex-wrap items-center gap-9 mb-7">
          <div className="w-32 h-32 rounded-full flex-shrink-0 flex items-center justify-center"
            style={{ background: `conic-gradient(${pass ? '#16A34A' : '#DC2626'} 0% ${result.percentage}%, #E5E7EB ${result.percentage}% 100%)` }}>
            <div className="w-[102px] h-[102px] rounded-full bg-white flex flex-col items-center justify-center">
              <span className="text-2xl font-extrabold text-gray-900">{result.percentage}%</span>
              <span className="text-[10.5px] text-gray-400">SCORE</span>
            </div>
          </div>
          <div className="flex-1 min-w-[240px]">
            <span className={`text-[12.5px] font-bold px-3.5 py-1 rounded-full ${pass ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'}`}>
              STATUS: {pass ? 'PASS' : 'FAIL'}
            </span>
            <h2 className="text-xl font-bold text-gray-900 mt-3 mb-4">Assessment Result</h2>
            <div className="flex gap-6">
              <div><div className="text-lg font-extrabold text-green-600">{result.score}</div><div className="text-[11.5px] text-gray-400">Correct</div></div>
              <div><div className="text-lg font-extrabold text-red-600">{answered - result.score}</div><div className="text-[11.5px] text-gray-400">Wrong</div></div>
              <div><div className="text-lg font-extrabold text-gray-400">{result.total - answered}</div><div className="text-[11.5px] text-gray-400">Unanswered</div></div>
            </div>
          </div>
          <div className="flex flex-col gap-2.5 w-[200px]">
            <Link to="/dashboard" className="text-center bg-gray-100 text-gray-700 font-semibold text-sm py-2.5 rounded-lg">Dashboard</Link>
            <button onClick={() => setShowReview(v => !v)} className="bg-gray-900 text-white font-semibold text-sm py-2.5 rounded-lg">
              {showReview ? 'Hide Answers' : 'View Answers'}
            </button>
            {pass && <Link to={`/practical/${subjectId}`} className="flex items-center justify-center gap-1.5 bg-indigo-600 text-white font-bold text-sm py-2.5 rounded-lg">Continue to Practical <IconArrowRight className="w-4 h-4" /></Link>}
            {!pass && <Link to={`/test/${subjectId}`} className="text-center bg-red-600 text-white font-bold text-sm py-2.5 rounded-lg">Retake Test</Link>}
          </div>
        </div>

        {showReview && (
          <>
            <h3 className="text-[15px] font-bold text-gray-900 mb-3.5">Answer Review</h3>
            <div className="flex flex-col gap-3.5">
              {result.evaluation.map(e => (
                <div key={e.idx} className={`bg-white border rounded-2xl overflow-hidden ${e.isCorrect ? 'border-green-200' : e.yourAnswer ? 'border-red-200' : 'border-gray-200 opacity-75'}`}>
                  <div className={`flex items-center gap-2 px-4.5 py-2.5 ${e.isCorrect ? 'bg-green-50' : e.yourAnswer ? 'bg-red-50' : 'bg-gray-50'}`}>
                    <span className={`font-extrabold flex items-center ${e.isCorrect ? 'text-green-600' : e.yourAnswer ? 'text-red-600' : 'text-gray-400'}`}>
                      {e.isCorrect ? <IconCheck className="w-4 h-4" /> : e.yourAnswer ? <IconCross className="w-4 h-4" /> : '—'}
                    </span>
                    <span className="text-[12.5px] font-bold text-gray-700">{e.isCorrect ? 'Correct' : e.yourAnswer ? 'Wrong' : 'Not Answered'} · Question {e.idx}</span>
                  </div>
                  <div className="p-4.5">
                    <p className="text-sm text-gray-900 mb-3">{e.question}</p>
                    <div className="flex gap-3 flex-wrap mb-2.5">
                      <div className={`flex-1 min-w-[160px] rounded-lg px-3 py-2.5 border ${e.isCorrect ? 'bg-green-50 border-green-200' : 'bg-red-50 border-red-200'}`}>
                        <div className="text-[10.5px] font-bold text-gray-500 mb-0.5">YOUR ANSWER</div>
                        <div className="text-[13px] text-gray-900">{e.yourAnswer || 'Not Answered'}</div>
                      </div>
                      <div className="flex-1 min-w-[160px] rounded-lg px-3 py-2.5 bg-gray-50 border border-gray-200">
                        <div className="text-[10.5px] font-bold text-gray-500 mb-0.5">CORRECT ANSWER</div>
                        <div className="text-[13px] text-gray-900">{e.correctAnswer}</div>
                      </div>
                    </div>
                    {e.explanation && <div className="bg-blue-50 rounded-lg px-3 py-2.5 text-[12.5px] text-blue-800">{e.explanation}</div>}
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
