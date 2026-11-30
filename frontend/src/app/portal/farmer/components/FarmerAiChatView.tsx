'use client';

import React, { useState, useEffect, useRef } from 'react';
import {
  Sprout,
  Bot,
  User,
  Send,
  RotateCcw,
  Sparkles,
  HelpCircle,
} from 'lucide-react';
import { farmerAiChatApi } from '@/services/api';

interface ChatMessage {
  id: string;
  sender: 'user' | 'bot';
  text: string;
  time: string;
}

interface FarmerAiChatViewProps {
  farmerName?: string;
}

/**
 * Component định dạng font chữ và trình bày văn bản câu trả lời từ AI
 * Loại bỏ triệt để các ký tự markdown thô (###, **, *) và hiển thị thẻ trực quan
 */
function FormattedAgriAnswer({ text }: { text: string }) {
  const lines = text.split('\n');

  const parseInlineStyles = (content: string) => {
    const parts = content.split(/(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g);
    return parts.map((part, i) => {
      if (part.startsWith('**') && part.endsWith('**') && part.length >= 4) {
        return (
          <strong key={i} className="font-bold text-[#0D4423]">
            {part.slice(2, -2)}
          </strong>
        );
      }
      if (part.startsWith('`') && part.endsWith('`') && part.length >= 2) {
        return (
          <span
            key={i}
            className="inline-block px-2 py-0.5 mx-0.5 rounded-md bg-emerald-100/90 text-emerald-950 font-mono text-xs font-bold"
          >
            {part.slice(1, -1)}
          </span>
        );
      }
      if (part.startsWith('*') && part.endsWith('*') && part.length >= 2) {
        return (
          <em key={i} className="italic text-gray-800">
            {part.slice(1, -1)}
          </em>
        );
      }
      return <span key={i}>{part}</span>;
    });
  };

  return (
    <div className="space-y-2 text-xs sm:text-[13px] leading-relaxed text-[#1F2937]">
      {lines.map((line, idx) => {
        const trimmed = line.trim();
        if (!trimmed) return <div key={idx} className="h-1" />;

        // Header ###
        if (trimmed.startsWith('###')) {
          const title = trimmed.replace(/^###\s*/, '').replace(/\*\*/g, '');
          return (
            <div key={idx} className="pt-2 pb-1 border-b border-emerald-100 flex items-center gap-1.5 text-[#10542C] font-heading font-black text-xs sm:text-sm">
              <span className="w-1.5 h-3.5 bg-emerald-600 rounded-full inline-block" />
              <span>{title}</span>
            </div>
          );
        }

        // Header ##
        if (trimmed.startsWith('##')) {
          const title = trimmed.replace(/^##\s*/, '').replace(/\*\*/g, '');
          return (
            <div key={idx} className="pt-2.5 pb-1 border-b border-emerald-200 flex items-center gap-1.5 text-[#0D4423] font-heading font-black text-sm">
              <span className="w-2 h-4 bg-[#10542C] rounded-full inline-block" />
              <span>{title}</span>
            </div>
          );
        }

        // Bullet point
        if (trimmed.startsWith('•') || trimmed.startsWith('-') || trimmed.startsWith('*')) {
          const content = trimmed.replace(/^[•\-*]\s*/, '');
          return (
            <div key={idx} className="flex items-start gap-2 pl-1 py-0.5">
              <span className="text-emerald-700 font-bold shrink-0 mt-0.5">•</span>
              <div className="flex-1 text-[#2C3E2E]">{parseInlineStyles(content)}</div>
            </div>
          );
        }

        // Numbered list
        const numMatch = trimmed.match(/^(\d+)\.\s*(.+)/);
        if (numMatch) {
          return (
            <div key={idx} className="flex items-start gap-2 pl-1 py-0.5">
              <span className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-emerald-100 text-emerald-900 text-[10px] font-bold shrink-0 mt-0.5">
                {numMatch[1]}
              </span>
              <div className="flex-1 text-[#2C3E2E]">{parseInlineStyles(numMatch[2])}</div>
            </div>
          );
        }

        // Đoạn văn thông thường
        return (
          <p key={idx} className="text-[#2C3E2E]">
            {parseInlineStyles(trimmed)}
          </p>
        );
      })}
    </div>
  );
}

export default function FarmerAiChatView({ farmerName }: FarmerAiChatViewProps) {
  const welcomeText =
    'Dạ em chào anh/chị nhà vườn và Hợp tác xã! Em là **Trợ lý Giải đáp Thông tin dành cho Nông dân / Nhà cung cấp (Farmer)** trên sàn thương mại điện tử nông sản B2B **HoNa Fresh**.\n\n' +
    'Nhiệm vụ của em là cung cấp thông tin, giải thích quy định, quy trình và kiến thức liên quan đến việc bán hàng của Farmer trên hệ thống:\n' +
    '• **Quy trình đăng bán & Tiêu chuẩn nông sản:** Tạo tin đăng mùa vụ (MOQ ≥ 200kg), tiêu chuẩn phân loại Loại 1/Loại 2, chứng nhận VietGAP/GlobalGAP/OCOP/PUC, quy cách đóng gói sọt nan và bảo quản lạnh.\n' +
    '• **Quy định Thương lượng (Negotiation):** Phiên trả giá RFQ, thời hạn phản hồi SLA (24h) và quy tắc tự động hủy khi quá hạn.\n' +
    '• **Quy trình Hợp đồng & Thu hoạch (Contract & Harvest):** 4 mốc hợp đồng (Milestones), bàn giao xe lạnh và tỷ lệ hao hụt cho phép (≤ 2-3%).\n' +
    '• **Chính sách Thanh toán & Ký quỹ (Escrow):** Tạm giữ cọc 30-50% bảo chứng an toàn, điều kiện giải ngân 2h-24h về ví, phí sàn và phạt vi phạm.\n' +
    '• **Quy định Khiếu nại & Sự cố:** Bằng chứng đóng gói ePOD cần lưu giữ và quy trình giải quyết tranh chấp chất lượng.\n\n' +
    'Anh/chị cần giải đáp quy định hoặc quy trình nào trên hệ thống HoNa Fresh cứ nhắn em ngay nhé!';

  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      sender: 'bot',
      text: welcomeText,
      time: 'Vừa xong',
    },
  ]);

  const [inputQuery, setInputQuery] = useState('');
  const [isReplying, setIsReplying] = useState(false);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const latestBotRef = useRef<HTMLDivElement | null>(null);

  // Tự cuộn thông minh:
  // - Nếu vừa gửi câu hỏi hoặc đang soạn tin: cuộn xuống để thấy câu hỏi và hiệu ứng đang soạn
  // - Khi bot hoàn tất phản hồi: cuộn mượt chính xác đến ĐẦU câu trả lời của bot để nông dân đọc ngay từ đầu
  useEffect(() => {
    const lastMsg = messages[messages.length - 1];
    if (lastMsg?.sender === 'bot') {
      const timer = setTimeout(() => {
        if (latestBotRef.current && scrollContainerRef.current) {
          const container = scrollContainerRef.current;
          const target = latestBotRef.current;
          const targetTop = target.offsetTop - container.offsetTop - 12;
          container.scrollTo({
            top: Math.max(0, targetTop),
            behavior: 'smooth',
          });
        }
      }, 100);
      return () => clearTimeout(timer);
    } else if (lastMsg?.sender === 'user' || isReplying) {
      const timer = setTimeout(() => {
        if (scrollContainerRef.current) {
          scrollContainerRef.current.scrollTo({
            top: scrollContainerRef.current.scrollHeight,
            behavior: 'smooth',
          });
        }
      }, 50);
      return () => clearTimeout(timer);
    }
  }, [messages, isReplying]);

  // Gửi tin nhắn và xử lý qua Backend (Bảo mật 100%, không để lộ Secret Key)
  const handleSendMessage = async (customText?: string) => {
    const textToSend = (customText ?? inputQuery).trim();
    if (!textToSend || isReplying) return;

    const timeNow = new Date().toLocaleTimeString('vi-VN', {
      hour: '2-digit',
      minute: '2-digit',
    });

    const userMessage: ChatMessage = {
      id: `user-${Date.now()}`,
      sender: 'user',
      text: textToSend,
      time: timeNow,
    };

    setMessages((prev) => [...prev, userMessage]);
    if (!customText) setInputQuery('');
    setIsReplying(true);

    let finalAnswer = '';

    // GỌI QUA BACKEND SPRING BOOT (BẢO MẬT TUYỆT ĐỐI NHƯ TRANG CHỦ)
    try {
      finalAnswer = await farmerAiChatApi(textToSend);
    } catch (err) {
      console.warn('Lỗi gọi API chatbot nông dân qua backend, chuyển sang fallback:', err);
    }

    // DỰ PHÒNG THEO NGUYÊN TẮC HỆ THỐNG NẾU MẤT KẾT NỐI MẠNG
    if (!finalAnswer) {
      finalAnswer =
        'Hiện tại tôi chưa có thông tin chính xác về vấn đề này trên hệ thống HoNa Fresh. Bạn vui lòng liên hệ bộ phận hỗ trợ của sàn để được giải đáp chi tiết.';
    }

    const botMessage: ChatMessage = {
      id: `bot-${Date.now()}`,
      sender: 'bot',
      text: finalAnswer,
      time: new Date().toLocaleTimeString('vi-VN', {
        hour: '2-digit',
        minute: '2-digit',
      }),
    };

    setMessages((prev) => [...prev, botMessage]);
    setIsReplying(false);
  };

  // Làm mới cuộc trò chuyện
  const handleResetChat = () => {
    setMessages([
      {
        id: `welcome-${Date.now()}`,
        sender: 'bot',
        text: welcomeText,
        time: new Date().toLocaleTimeString('vi-VN', {
          hour: '2-digit',
          minute: '2-digit',
        }),
      },
    ]);
  };

  return (
    <div className="flex-1 flex flex-col h-full min-h-0 bg-white rounded-3xl border border-[#EAECE8] shadow-sm overflow-hidden">
      {/* Chatbot Header */}
      <div className="shrink-0 px-5 sm:px-6 py-3.5 bg-gradient-to-r from-[#10542C] via-emerald-800 to-[#10542C] text-white flex items-center justify-between border-b border-emerald-900/40">
        <div className="flex items-center gap-3">
          <div className="relative">
            <div className="w-10 h-10 rounded-2xl bg-white/15 backdrop-blur-md border border-white/25 flex items-center justify-center text-emerald-300 shadow-inner">
              <Sprout className="w-5 h-5 text-emerald-300" />
            </div>
            <span className="absolute -bottom-0.5 -right-0.5 w-3 h-3 bg-emerald-400 border-2 border-[#10542C] rounded-full animate-pulse" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-sm sm:text-base font-heading font-black tracking-wide text-white">
                Trợ Lý HoNa Fresh
              </h2>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/50 border border-emerald-300/40 text-emerald-100 flex items-center gap-1">
                AI Cố Vấn Nông Nghiệp & Chuỗi Lạnh
              </span>
            </div>
            <p className="text-[11px] text-emerald-100/80 flex items-center gap-1.5 mt-0.5">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 inline-block" />
              Khảo sát giá sỉ chợ đầu mối, tư vấn thu hoạch rau củ chuẩn VietGAP & bảo quản xe lạnh
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {/* Nút Làm mới chat */}
          <button
            type="button"
            onClick={handleResetChat}
            title="Bắt đầu phiên hội thoại mới"
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-medium border border-white/15 transition cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Làm mới chat</span>
          </button>
        </div>
      </div>

      {/* Message Stream */}
      <div ref={scrollContainerRef} className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5 space-y-4 bg-gradient-to-b from-[#FBFDFB] via-[#F8FAF7] to-[#F3F6F2]">
        {messages.map((msg, idx) => {
          const isLatestBot = msg.sender === 'bot' && idx === messages.length - 1;
          return (
          <div
            key={msg.id}
            ref={isLatestBot ? latestBotRef : null}
            className={`flex items-start gap-2.5 ${
              msg.sender === 'user' ? 'justify-end' : 'justify-start'
            }`}
          >
            {msg.sender === 'bot' && (
              <div className="w-8 h-8 rounded-xl bg-[#10542C] text-emerald-300 flex items-center justify-center shrink-0 shadow-xs border border-emerald-700/50 mt-1">
                <Bot className="w-4 h-4" />
              </div>
            )}

            <div
              className={`max-w-[85%] sm:max-w-[75%] space-y-1 flex flex-col ${
                msg.sender === 'user' ? 'items-end' : 'items-start'
              }`}
            >
              <div
                className={`flex items-center gap-2 text-[10.5px] text-gray-500 px-1 ${
                  msg.sender === 'user' ? 'justify-end' : 'justify-start'
                }`}
              >
                <span className="font-semibold text-gray-700">
                  {msg.sender === 'user' ? farmerName || 'Bà con nông dân' : 'Trợ Lý HoNa Fresh'}
                </span>
                {msg.time && <span>• {msg.time}</span>}
              </div>

              <div
                className={`p-3.5 sm:p-4 rounded-2xl text-xs sm:text-[13px] leading-relaxed shadow-xs ${
                  msg.sender === 'user'
                    ? 'bg-[#10542C] text-white rounded-tr-xs shadow-emerald-950/10'
                    : 'bg-white border border-[#E3E8E1] text-[#1E293B] rounded-tl-xs'
                }`}
              >
                {msg.sender === 'user' ? (
                  <p className="leading-relaxed whitespace-pre-line">{msg.text}</p>
                ) : (
                  <FormattedAgriAnswer text={msg.text} />
                )}
              </div>
            </div>

            {msg.sender === 'user' && (
              <div className="w-8 h-8 rounded-xl bg-emerald-100 text-[#10542C] flex items-center justify-center shrink-0 shadow-xs border border-emerald-200 mt-1">
                <User className="w-4 h-4" />
              </div>
            )}
          </div>
          );
        })}

        {isReplying && (
          <div className="flex items-start gap-2.5 justify-start">
            <div className="w-8 h-8 rounded-xl bg-[#10542C] text-emerald-300 flex items-center justify-center shrink-0 shadow-xs">
              <Bot className="w-4 h-4" />
            </div>
            <div className="bg-white border border-emerald-200/80 rounded-2xl rounded-tl-xs p-3.5 shadow-xs flex items-center gap-3">
              <div className="flex gap-1.5">
                <span className="w-2 h-2 rounded-full bg-emerald-600 animate-bounce [animation-delay:-0.3s]" />
                <span className="w-2 h-2 rounded-full bg-emerald-600 animate-bounce [animation-delay:-0.15s]" />
                <span className="w-2 h-2 rounded-full bg-emerald-600 animate-bounce" />
              </div>
              <span className="text-xs text-emerald-800 font-medium">
                Trợ lý HoNa Fresh đang phân tích dữ liệu...
              </span>
            </div>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Suggestions / Quick chips */}
      <div className="shrink-0 px-4 py-2 bg-[#F6F8F5] border-t border-[#EAECE8] flex items-center gap-2 overflow-x-auto no-scrollbar">
        <span className="text-[11px] font-bold text-gray-600 shrink-0 flex items-center gap-1">
          <Sparkles className="w-3 h-3 text-amber-500" /> Gợi ý chủ đề:
        </span>
        {[
          {
            label: '📦 Tạo tin đăng & Phân loại hàng?',
            query: 'Làm thế nào để tạo tin đăng mùa vụ (MOQ) và tiêu chuẩn phân loại hàng Loại 1, Loại 2 trên sàn quy định thế nào?',
          },
          {
            label: '🤝 Quy định thương lượng RFQ?',
            query: 'Cách thức hoạt động của phiên trả giá RFQ, thời hạn phản hồi SLA và cơ chế tự động hủy khi quá hạn thế nào?',
          },
          {
            label: '📑 Hợp đồng & Mốc thu hoạch?',
            query: 'Các giai đoạn thực hiện hợp đồng B2B (4 mốc), quy định bàn giao xe lạnh và tỷ lệ hao hụt cho phép là bao nhiêu?',
          },
          {
            label: '💰 Ký quỹ Escrow & Giải ngân ví?',
            query: 'Cơ chế bảo chứng ký quỹ Escrow hoạt động ra sao, điều kiện giải ngân tiền về ví nhà vườn và phí sàn là bao nhiêu?',
          },
          {
            label: '🛡️ Quy định khiếu nại & Bằng chứng?',
            query: 'Khi có tranh chấp chất lượng, Farmer cần lưu giữ những loại bằng chứng nào và quy trình giải quyết sự cố ra sao?',
          },
          {
            label: '❄️ Đóng gói & Hạ nhiệt Pre-cooling?',
            query: 'Quy cách đóng gói sọt nan và kỹ thuật hạ nhiệt sơ bộ (Pre-cooling) trước khi giao xe lạnh quy định thế nào?',
          },
        ].map((chip, idx) => (
          <button
            key={idx}
            type="button"
            onClick={() => handleSendMessage(chip.query)}
            className="px-3 py-1.5 bg-white hover:bg-emerald-50 text-gray-700 hover:text-[#10542C] border border-[#DEE3DC] hover:border-emerald-300 rounded-xl text-xs font-medium shrink-0 transition-all shadow-2xs hover:shadow-xs cursor-pointer"
          >
            {chip.label}
          </button>
        ))}
      </div>

      {/* Input Chat Box */}
      <div className="shrink-0 p-3 sm:p-3.5 bg-white border-t border-[#EAECE8]">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSendMessage();
          }}
          className="flex items-center gap-2 sm:gap-2.5"
        >
          <div className="flex-1 relative flex items-center">
            <input
              type="text"
              value={inputQuery}
              onChange={(e) => setInputQuery(e.target.value)}
              placeholder="Hỏi về quy trình đăng bán, thương lượng RFQ, hợp đồng thu hoạch, ký quỹ Escrow... (Nhấn Enter)"
              className="w-full px-4 py-2.5 sm:py-3 bg-[#F8FAF7] border border-[#DDE2DB] rounded-2xl text-xs sm:text-sm text-gray-800 placeholder:text-gray-400 focus:outline-none focus:border-emerald-600 focus:bg-white focus:ring-3 focus:ring-emerald-500/15 transition"
            />
          </div>

          <button
            type="submit"
            disabled={!inputQuery.trim() || isReplying}
            className="px-4 sm:px-5 py-2.5 sm:py-3 bg-[#10542C] hover:bg-emerald-800 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs sm:text-sm font-bold rounded-2xl shadow-sm hover:shadow flex items-center gap-2 transition cursor-pointer shrink-0"
          >
            <span>Gửi</span>
            <Send className="w-4 h-4" />
          </button>
        </form>
      </div>
    </div>
  );
}
