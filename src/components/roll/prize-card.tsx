// 对应旧版 child-prize-roll：封面 + x{num}（角标样式见 roll/page 的 .hx-roll-prize-num）+ 名称
export function RollPrizeCard(props: {
  name: string
  cover_pic: string
  num: number
}) {
  return (
    <div className="overflow-hidden rounded-[calc(12*var(--rpx))] bg-white">
      <div className="p-[2px]">
        <div className="relative z-0 w-full overflow-hidden rounded-[calc(12*var(--rpx))] bg-gradient-to-b from-[#FFF1C7] to-[#FFFBF0] pb-[100%]">
          <img
            src={props.cover_pic}
            alt=""
            className="absolute left-0 top-0 size-full object-cover"
          />
          {props.num > 0 && (
            <div className="hx-roll-prize-num absolute bottom-0 right-0 w-fit rounded-tl-[calc(8*var(--rpx))] bg-white px-[calc(10*var(--rpx))] py-[calc(4*var(--rpx))] text-[calc(16*var(--rpx))] font-bold text-black">
              {`x${props.num}`}
            </div>
          )}
        </div>
      </div>
      <div className="box-border p-[calc(16*var(--rpx))]">
        <div className="truncate text-[calc(20*var(--rpx))] font-bold leading-none text-black">
          {props.name}
        </div>
      </div>
    </div>
  )
}
